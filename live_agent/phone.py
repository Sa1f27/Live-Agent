"""The rules of the phone line: which numbers may be called, how often, and what a call's status is called.

An open "call any number" box invites toll fraud and prank calls, so every request passes the same gate before
anything is dialed: a real number, in an allowed country, of an ordinary type, not on the do-not-call list, within
the limits per visitor, per number and per day.
"""

import hashlib
import hmac
import ipaddress
import re
from enum import StrEnum

import phonenumbers
from livekit import api
from phonenumbers import NumberParseException, PhoneNumberType

from .config import Settings
from .job import Line
from .store import Store

HOUR, DAY = 3600, 86400
CALLER = "caller"  # the phone's participant identity in the room
STATUS = "call.status"  # the agent's attribute that the page follows
CARRIER = "call.carrier"  # what the carrier answered when a call failed, like "486 Busy Here"

# Premium-rate, shared-cost and similar ranges are where toll fraud lives.
ORDINARY = {
    PhoneNumberType.MOBILE,
    PhoneNumberType.FIXED_LINE,
    PhoneNumberType.FIXED_LINE_OR_MOBILE,
    PhoneNumberType.VOIP,
}


class Status(StrEnum):
    DIALING = "dialing"  # the page reads ringing from the phone's own SIP status
    ANSWERED = "answered"  # somebody or something picked up; who it is follows
    PERSON = "person"
    SCREENER = "screener"
    VOICEMAIL = "voicemail"
    MENU = "menu"
    RECORDING = "recording"  # an announcement such as "this number is switched off"
    BUSY = "busy"
    DECLINED = "declined"
    NO_ANSWER = "no-answer"
    UNREACHABLE = "unreachable"
    FAILED = "failed"
    NO_MODEL = "no-model"  # the LLM stopped answering, on the phone or in the browser
    NO_SPEECH = "no-speech"  # speech-to-text or text-to-speech stopped, for example without credit


class Refused(Exception):
    """The call can't be placed. The message is shown to the visitor."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


def parse_number(raw: str, countries: list[str] | None) -> str:
    """The number in E.164 form, or Refused. `countries` None allows every country."""
    try:
        number = phonenumbers.parse(raw, None)
    except NumberParseException:
        raise Refused(422, "Enter the full number with its country code, like +49 151 23456789.") from None
    if not phonenumbers.is_valid_number(number):
        raise Refused(422, "That number doesn't exist. Check the digits.")
    # By region and not by country code: +1 also covers Caribbean countries with costly routes.
    if countries is not None and phonenumbers.region_code_for_number(number) not in countries:
        raise Refused(422, "I can't call that country yet. Talk to the agent in the browser instead.")
    if phonenumbers.number_type(number) not in ORDINARY:
        raise Refused(422, "Enter an ordinary mobile or landline number.")
    return phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)


def number_key(cfg: Settings, number: str) -> str:
    """A keyed hash, so limits and the do-not-call list never store the number itself."""
    assert cfg.seal_key
    return hmac.new(cfg.seal_key.get_secret_value().encode(), number.encode(), hashlib.sha256).hexdigest()


def masked(number: str) -> str:
    return f"{number[:3]}...{number[-2:]}"


def check_line(line: Line) -> Line:
    """A visitor's SIP host must be a public one, so the form can't be used to reach machines on a private network."""
    host, _, port = line.host.strip().removeprefix("sip:").partition(":")
    try:
        public = ipaddress.ip_address(host).is_global
    except ValueError:
        public = bool(re.fullmatch(r"(?!-)[a-zA-Z0-9-]{1,63}(\.[a-zA-Z0-9-]{1,63})+", host)) and not host.endswith(
            (".local", ".internal", ".localhost")
        )
    if not public or (port and not port.isdigit()):
        raise Refused(422, "Enter the SIP address your carrier gave you, like example.pstn.twilio.com.")
    host = f"{host}:{port}" if port else host
    return line.model_copy(update={"host": host, "caller_id": parse_number(line.caller_id, None)})


async def authorize(cfg: Settings, store: Store, raw: str, visitor: str, *, own_line: bool = False) -> str:
    """The number to dial if every rule allows it, or Refused. Counts against the limits.

    On their own line a visitor pays the carrier, so any country is fine and a number may be called more often.
    """
    number = parse_number(raw, None if own_line else cfg.phone_countries)
    key = number_key(cfg, number)
    if await store.blocked(key):
        raise Refused(403, "This number asked not to be called.")
    if not await store.hit(f"call:visitor:{visitor}", cfg.calls_per_visitor_hour, HOUR):
        raise Refused(429, "That's a lot of calls for one hour. Try again later.")
    if not own_line and not await store.hit(f"call:number:{key}", cfg.calls_per_number_day, DAY):
        raise Refused(429, "This number was already called today. Try again tomorrow.")
    if not await store.hit("call:all", cfg.calls_per_day, DAY):
        raise Refused(429, "Today's calls are used up. Talk to the agent in the browser instead.")
    return number


def carrier_answer(error: api.TwirpError) -> str | None:
    """The SIP response of a failed dial. None if the carrier never sent one."""
    code = getattr(error, "sip_status_code", None)
    return f"{code} {getattr(error, 'sip_status', None) or ''}".strip() if code else None


def failure(error: api.TwirpError, *, rang: bool) -> Status:
    """What a failed dial means, from the SIP response the carrier sent. Without a response it timed out: either
    nobody picked up, or the carrier never answered at all."""
    code = getattr(error, "sip_status_code", None)
    if code in (486, 600):
        return Status.BUSY
    if code in (403, 603):
        return Status.DECLINED
    timed_out = code == 408 or error.status == 408 or error.code == api.TwirpErrorCode.DEADLINE_EXCEEDED
    if code in (480, 487) or (timed_out and rang):
        return Status.NO_ANSWER
    if code in (404, 410, 484, 604):
        return Status.UNREACHABLE
    return Status.FAILED

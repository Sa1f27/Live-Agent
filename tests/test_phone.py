"""The rules of the phone line: who may be called, how often, and what a failed call is reported as."""

import pytest
from livekit import api
from livekit.api.twirp_client import SipCallError
from pydantic import SecretStr

from live_agent.config import Settings
from live_agent.dialer import call_request
from live_agent.job import Job, Line
from live_agent.phone import (
    Refused,
    Status,
    authorize,
    carrier_answer,
    check_line,
    failure,
    number_key,
    parse_number,
)
from live_agent.store import MemoryStore

NUMBER = "+4915123456789"


def config(**overrides) -> Settings:
    return Settings(_env_file=None, seal_key=SecretStr("a-test-key"), **overrides)


def test_numbers_are_normalised():
    assert parse_number(" +49 1512 345-6789 ", ["DE"]) == NUMBER


@pytest.mark.parametrize(
    "raw",
    [
        "0151 23456789",  # no country code
        "+49 111",  # doesn't exist
        "hello",
        "+33 6 12 34 56 78",  # a country that isn't allowed
        "+1 876 555 1234",  # +1, but Jamaica
        "+49 900 1234567",  # premium rate
        "+49 800 1234567",  # toll free
    ],
)
def test_numbers_that_are_refused(raw):
    with pytest.raises(Refused):
        parse_number(raw, ["DE", "US"])


@pytest.mark.parametrize("host", ["example.pstn.twilio.com", "sip.telnyx.com:5061", "sip:sip.telnyx.com", "8.8.8.8"])
def test_public_carriers_are_accepted(host):
    line = check_line(Line(host=host, caller_id="+49 30 901820"))
    assert line.caller_id == "+4930901820" and not line.host.startswith("sip:")


@pytest.mark.parametrize(
    "host", ["localhost", "redis", "10.0.0.5", "127.0.0.1:5060", "169.254.169.254", "db.internal", "a.com/x", "a.com:x"]
)
def test_private_addresses_are_refused(host):
    with pytest.raises(Refused):
        check_line(Line(host=host, caller_id="+4930901820"))


async def test_each_limit_holds():
    cfg = config(calls_per_visitor_hour=2, calls_per_number_day=2, calls_per_day=3)
    store = MemoryStore()
    other = "+4915123456780"
    await authorize(cfg, store, NUMBER, "a")
    await authorize(cfg, store, NUMBER, "a")
    with pytest.raises(Refused, match="one hour"):
        await authorize(cfg, store, other, "a")
    with pytest.raises(Refused, match="already called"):
        await authorize(cfg, store, NUMBER, "b")
    await authorize(cfg, store, other, "c")
    with pytest.raises(Refused, match="used up"):
        await authorize(cfg, store, "+4915123456781", "d")


async def test_an_own_line_calls_any_country_within_the_same_daily_budget():
    cfg, store = config(calls_per_day=2, calls_per_number_day=1), MemoryStore()
    for _ in range(2):  # the carrier's bill is the visitor's, so one number may ring more often
        assert await authorize(cfg, store, "+33 6 12 34 56 78", "a", own_line=True) == "+33612345678"
    with pytest.raises(Refused, match="used up"):
        await authorize(cfg, store, NUMBER, "a", own_line=True)


async def test_do_not_call_covers_every_line_and_stores_no_number():
    cfg, store = config(), MemoryStore()
    await store.block(number_key(cfg, NUMBER))
    for own_line in (False, True):
        with pytest.raises(Refused, match="not to be called"):
            await authorize(cfg, store, NUMBER, "a", own_line=own_line)
    assert NUMBER[1:] not in repr(store.do_not_call)


@pytest.mark.parametrize(
    ("code", "status"),
    [(486, "busy"), (600, "busy"), (603, "declined"), (403, "declined"), (480, "no-answer"), (404, "unreachable")],
)
def test_the_carriers_answer_becomes_a_status(code, status):
    error = SipCallError("failed_precondition", "", status=412, metadata={"sip_status_code": str(code)})
    assert failure(error, rang=True) == status


def test_the_page_can_show_what_the_carrier_answered():
    busy = SipCallError(
        "unavailable", "busy", status=503, metadata={"sip_status_code": "486", "sip_status": "Busy Here"}
    )
    assert carrier_answer(busy) == "486 Busy Here"
    assert carrier_answer(api.TwirpError("canceled", "sip request timed out", status=408)) is None


def test_silence_means_nobody_picked_up_only_if_the_phone_rang():
    error = api.TwirpError("canceled", "sip request timed out", status=408)
    assert failure(error, rang=True) == Status.NO_ANSWER
    assert failure(error, rang=False) == Status.FAILED


@pytest.mark.parametrize(("host", "header"), [("sip.telnyx.com:5061", "me"), ("example.pstn.twilio.com", None)])
def test_telnyx_is_told_whose_call_it_is(host, header):
    job = Job(channel="phone", number=NUMBER, line=Line(host=host, username="me", password="x", caller_id=NUMBER))
    assert call_request(config(), job, "room").headers.get("X-Telnyx-Username") == header

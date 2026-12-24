"""One outbound call, from dialing to a person on the line.

The agent is in the room with its models warm before the phone rings, so it can answer the first "hello". Whoever
picks up speaks first, and LiveKit's answering-machine detection decides from what they say who that is: a person
gets the conversation, a call screener is told who is calling, a voicemail gets one short message and a phone menu
gets a hang-up. An unclear answer is treated as a person: hanging up on someone is worse than talking to a machine.
"""

import asyncio
import logging

from google.protobuf.duration_pb2 import Duration
from livekit import api, rtc
from livekit.agents import AgentSession, JobContext
from livekit.agents.voice.amd import AMD, AMDCategory, AMDPredictionEvent, AMDReason

from .assistant import background, phone_greeting, screener, voicemail
from .config import Settings
from .job import Job
from .persona import Persona
from .phone import CALLER, STATUS, Status, failure, masked

log = logging.getLogger("live-agent")

HANG_UP = {AMDCategory.MACHINE_VM, AMDCategory.MACHINE_IVR, AMDCategory.MACHINE_UNAVAILABLE}


async def report(ctx: JobContext, status: Status) -> None:
    """Shows the call's status on the page that asked for it. The call never fails over a page that isn't there."""
    try:
        await ctx.room.local_participant.set_attributes({STATUS: status})
    except Exception as exc:
        log.info("status %s not reported: %s", status, exc)


async def hang_up(ctx: JobContext, status: Status | None = None) -> None:
    """Ends the call for everyone: deleting the room is what hangs up the phone."""
    if status:
        await report(ctx, status)
    await asyncio.sleep(0.5)  # time for the page to receive the reason
    await ctx.delete_room()


def call_request(cfg: Settings, job: Job, room: str) -> api.CreateSIPParticipantRequest:
    request = api.CreateSIPParticipantRequest(
        sip_call_to=job.number,
        room_name=room,
        participant_identity=CALLER,
        participant_name="Phone",
        hide_phone_number=True,
        krisp_enabled=True,  # noise cancellation on LiveKit Cloud; ignored by a self-hosted server
        wait_until_answered=True,
        ringing_timeout=Duration(seconds=cfg.ring_seconds),
        max_call_duration=Duration(seconds=cfg.max_session_seconds + 60),
    )
    if job.line:  # the visitor's own carrier, given with the request instead of saved as a trunk
        request.trunk.hostname = job.line.host
        request.trunk.auth_username = job.line.username
        request.trunk.auth_password = job.line.password
        request.sip_number = job.line.caller_id
    else:
        request.sip_trunk_id = cfg.sip_trunk_id or ""
    return request


async def dial(ctx: JobContext, cfg: Settings, session: AgentSession, job: Job, persona: Persona) -> bool:
    """Places the call. True once a person may be on the line; False when the call is already over."""
    who = masked(job.number or "")
    await report(ctx, Status.DIALING)
    detector = AMD(
        session,
        # Always the same quick model on LiveKit Inference: the answer has to come within two seconds, and a visitor's
        # own LLM may be too slow for that.
        llm=cfg.cascade_llm,
        participant_identity=CALLER,
        screening_instructions=screener(persona),
        voicemail_instructions=voicemail(persona),
        ivr_instructions=None,
        idle_timeout=4.0,  # someone who picks up and says nothing is greeted after this long
    )

    @detector.on("amd_prediction")
    def _on_prediction(ev: AMDPredictionEvent) -> None:
        log.info("answered by: %s (%s)", ev.category.value, ev.reason.value)
        if ev.category == AMDCategory.MACHINE_VM:
            background(report(ctx, Status.VOICEMAIL))

    rang = asyncio.Event()

    @ctx.room.on("participant_attributes_changed")
    def _on_attributes(changed: dict[str, str], phone: rtc.Participant) -> None:
        if phone.identity == CALLER and changed.get("sip.callStatus") == "ringing":
            rang.set()

    async with detector:
        try:
            await ctx.api.sip.create_sip_participant(call_request(cfg, job, ctx.room.name))
        except api.TwirpError as exc:
            status = failure(exc, rang=rang.is_set())
            log.info("call to %s: %s (%s)", who, status, exc)
            await hang_up(ctx, status)
            return False

        log.info("call to %s answered", who)
        await report(ctx, Status.ANSWERED)
        result = await detector.execute()

    log.info("detection finished: %s (%s)", result.category.value, result.reason.value)
    if result.reason == AMDReason.PARTICIPANT_DISCONNECTED:
        return False
    if result.category in HANG_UP:
        await hang_up(ctx)
        return False
    if result.last_prediction is None:  # picked up, but nobody has spoken yet
        session.generate_reply(instructions=phone_greeting(persona))
    return True

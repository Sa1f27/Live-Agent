"""The agent worker: LiveKit dispatches it into a room when a visitor starts a conversation.

Run locally with `uv run python -m live_agent.worker dev`, or `start` in production.
"""

import asyncio
import contextlib
import json
import logging
import time

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    NOT_GIVEN,
    AgentServer,
    AgentSession,
    AgentStateChangedEvent,
    CloseEvent,
    ErrorEvent,
    JobContext,
    JobProcess,
    MetricsCollectedEvent,
    UserStateChangedEvent,
    cli,
    llm,
    metrics,
    room_io,
    stt,
    tts,
)
from livekit.plugins import silero

from .assistant import Visit, VoiceAgent, background
from .config import Settings, settings
from .dialer import dial, hang_up, report
from .engines import session_options
from .job import Job, unpack
from .persona import host_persona, visitor_persona
from .phone import CALLER, Status, number_key
from .summary import send

log = logging.getLogger("live-agent")

# The framework reads LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET from the environment, not from Settings, so a
# .env file has to reach os.environ before the server starts. Real environment variables still win.
load_dotenv()

# Long enough to write and send the summary after the visitor has left.
server = AgentServer(shutdown_process_timeout=30.0)


def prewarm(proc: JobProcess) -> None:
    host_persona()  # a persona file that can't be read shows up now, not in the first call
    # Load the VAD once per process, not per conversation, so a new visitor doesn't wait for it.
    proc.userdata["vad"] = silero.VAD.load()


server.setup_fnc = prewarm


def latency_event(m: metrics.AgentMetrics) -> dict[str, float | str] | None:
    """The per-turn numbers the browser's latency panel shows, in milliseconds."""
    if isinstance(m, metrics.EOUMetrics):
        return {"kind": "end_of_turn", "ms": round(m.end_of_utterance_delay * 1000)}
    if isinstance(m, metrics.LLMMetrics) and m.ttft > 0:
        return {"kind": "llm_first_token", "ms": round(m.ttft * 1000)}
    if isinstance(m, metrics.TTSMetrics) and m.ttfb > 0:
        return {"kind": "tts_first_audio", "ms": round(m.ttfb * 1000)}
    if isinstance(m, metrics.RealtimeModelMetrics) and m.ttft > 0:
        return {"kind": "model_first_audio", "ms": round(m.ttft * 1000)}
    return None


def broken(error: object) -> Status | None:
    """Which part has stopped for good, so the page can say it. None while the framework is still retrying."""
    if getattr(error, "recoverable", True):
        return None
    if isinstance(error, (llm.LLMError, llm.RealtimeModelError)):
        return Status.NO_MODEL
    return Status.NO_SPEECH if isinstance(error, (stt.STTError, tts.TTSError)) else None


async def visitor_waits(room: rtc.Room, seconds: float = 6.0) -> bool:
    """Whether the page is still in the room. A sleeping agent can take longer to start than the visitor stays, and
    a phone that rings after they have left would be a surprise. A page that is just connecting gets a moment."""
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if any(p.kind == rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD for p in room.remote_participants.values()):
            return True
        await asyncio.sleep(0.1)
    return False


@server.rtc_session(agent_name=settings().agent_name)
async def entrypoint(ctx: JobContext) -> None:
    cfg = settings()
    job = unpack(ctx.job.metadata, cfg.seal_key, ctx.room.name)
    if job is None:
        log.warning("job refused: its details were changed, too old or meant for another room")
        await ctx.delete_room()
        return
    await ctx.connect()
    if not await visitor_waits(ctx.room):
        log.info("nobody is waiting any more: %s not started", job.channel)
        await ctx.delete_room()
        return
    if job.channel == "web":
        await converse(ctx, cfg, job)
        return
    try:
        await converse(ctx, cfg, job)
    except Exception:
        # The page is waiting for a phone to ring: tell it, instead of leaving it on "calling".
        log.exception("call failed")
        await hang_up(ctx, Status.FAILED)


async def converse(ctx: JobContext, cfg: Settings, job: Job) -> None:
    on_phone = job.channel == "phone"
    persona = visitor_persona(job.prompt) if job.prompt else host_persona()
    visit = Visit(channel=job.channel, number_key=number_key(cfg, job.number) if job.number else None)
    started = time.monotonic()
    # The phone always runs the cascade: telling a person from a voicemail needs the transcript of each turn before
    # the reply starts, which a speech-to-speech model with its own turn detection doesn't offer.
    engine = "cascade" if on_phone else job.engine
    session: AgentSession[Visit] = AgentSession(
        userdata=visit, **session_options(cfg, ctx.proc.userdata["vad"], engine, job.model, job.speech)
    )
    usage = metrics.UsageCollector()

    @session.on("metrics_collected")
    def _on_metrics(ev: MetricsCollectedEvent) -> None:
        usage.collect(ev.metrics)
        event = latency_event(ev.metrics)
        if event:
            background(ctx.room.local_participant.publish_data(json.dumps(event), reliable=True, topic="latency"))

    # The number visitors feel: from the end of their sentence to the agent's first sound. Measured here for every
    # engine, because a speech-to-speech model doesn't report end-of-turn or first-token timings of its own.
    user_finished: list[float | None] = [None]

    @session.on("user_state_changed")
    def _on_user(ev: UserStateChangedEvent) -> None:
        if ev.old_state == "speaking" and ev.new_state == "listening":
            user_finished[0] = ev.speech_timestamp or ev.created_at

    @session.on("agent_state_changed")
    def _on_agent(ev: AgentStateChangedEvent) -> None:
        if ev.new_state != "speaking" or user_finished[0] is None:
            return
        ms = round((ev.created_at - user_finished[0]) * 1000)
        user_finished[0] = None
        if 0 < ms < 15000:
            event = {"kind": "first_audio", "ms": ms}
            background(ctx.room.local_participant.publish_data(json.dumps(event), reliable=True, topic="latency"))

    gave_up = asyncio.Event()

    async def _give_up(status: Status, *, can_speak: bool) -> None:
        """A model is out of quota or down. If the voice still works, say it instead of leaving a silent line."""
        await report(ctx, status)
        if can_speak:
            with contextlib.suppress(Exception):
                await session.say("Sorry, the language model isn't answering, so I have to end this call.")
        await hang_up(ctx, status)

    @session.on("error")
    def _on_error(ev: ErrorEvent) -> None:
        status = broken(ev.error)
        if status and not gave_up.is_set():
            gave_up.set()
            background(_give_up(status, can_speak=isinstance(ev.error, llm.LLMError)))

    async def _after() -> None:
        turns = [
            (item.role, item.text_content or "")
            for item in session.history.items
            if item.type == "message" and item.role in ("user", "assistant") and item.text_content
        ]
        log.info("usage: %s", usage.get_summary())
        if persona.visitors:  # what is said on a visitor's own prompt is theirs: nobody else gets a copy
            return
        await send(cfg, visit, turns, time.monotonic() - started)

    ctx.add_shutdown_callback(_after)

    # LiveKit Cloud can record sessions. Never one on a visitor's own prompt.
    record = False if persona.visitors else NOT_GIVEN
    if on_phone:
        # The page that asked for the call is in the room too, to show it. The agent listens to the phone only.
        options = room_io.RoomOptions(participant_identity=CALLER)
        await session.start(agent=VoiceAgent(persona, "phone"), room=ctx.room, room_options=options, record=record)

        @ctx.room.local_participant.register_rpc_method("hang_up")
        async def _hang_up(_: rtc.RpcInvocationData) -> str:
            background(hang_up(ctx))
            return "ok"

        @session.on("close")
        def _on_close(ev: CloseEvent) -> None:
            # Whoever ended it, nobody is left on an open line; a broken engine is reported as one.
            if not gave_up.is_set():
                background(hang_up(ctx, Status.FAILED if ev.error else None))

        if not await dial(ctx, cfg, session, job, persona):
            return
    else:
        looks_up = (engine or cfg.engine) != "cascade"
        await session.start(agent=VoiceAgent(persona, looks_up=looks_up), room=ctx.room, record=record)

    # A conversation has a time limit, so the free agent minutes last. The agent says goodbye itself.
    async def _limit() -> None:
        await asyncio.sleep(cfg.max_session_seconds)
        handle = session.generate_reply(
            instructions="Time's up for this demo. Thank them and say goodbye in one sentence."
        )
        await handle.wait_for_playout()
        if on_phone:
            await hang_up(ctx)
        ctx.shutdown(reason="session time limit")

    background(_limit())


if __name__ == "__main__":
    cli.run_app(server)

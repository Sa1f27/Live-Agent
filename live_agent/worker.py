"""The agent worker: LiveKit dispatches it into a room when a visitor starts a conversation.

Run locally with `uv run python -m live_agent.worker dev`, or `start` in production.
"""

import asyncio
import json
import logging
import time

from livekit.agents import AgentServer, AgentSession, JobContext, JobProcess, MetricsCollectedEvent, cli, metrics
from livekit.plugins import silero

from .assistant import Huzaifah, Visit, background
from .config import settings
from .engines import session_options
from .summary import send

log = logging.getLogger("live-agent")

server = AgentServer()


def prewarm(proc: JobProcess) -> None:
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


@server.rtc_session(agent_name=settings().agent_name)
async def entrypoint(ctx: JobContext) -> None:
    cfg = settings()
    visit = Visit()
    started = time.monotonic()
    session: AgentSession[Visit] = AgentSession(userdata=visit, **session_options(cfg, ctx.proc.userdata["vad"]))
    usage = metrics.UsageCollector()

    @session.on("metrics_collected")
    def _on_metrics(ev: MetricsCollectedEvent) -> None:
        usage.collect(ev.metrics)
        event = latency_event(ev.metrics)
        if event:
            background(ctx.room.local_participant.publish_data(json.dumps(event), reliable=True, topic="latency"))

    async def _after() -> None:
        turns = [
            (item.role, item.text_content or "")
            for item in session.history.items
            if item.type == "message" and item.role in ("user", "assistant") and item.text_content
        ]
        log.info("usage: %s", usage.get_summary())
        await send(cfg, visit, turns, time.monotonic() - started)

    ctx.add_shutdown_callback(_after)

    await session.start(agent=Huzaifah(), room=ctx.room)

    # A conversation has a time limit, so the free agent minutes last. The agent says goodbye itself.
    async def _limit() -> None:
        await asyncio.sleep(cfg.max_session_seconds)
        handle = session.generate_reply(
            instructions="Time's up for this demo. Thank them in one sentence and mention the email on screen."
        )
        await handle.wait_for_playout()
        ctx.shutdown(reason="session time limit")

    background(_limit())


if __name__ == "__main__":
    cli.run_app(server)

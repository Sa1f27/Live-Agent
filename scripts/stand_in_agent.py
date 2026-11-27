"""A stand-in for the real agent, for working on the web app without model keys. Development only.

It joins the newest visit room as an agent participant and plays a scripted exchange: agent state changes, a
synthetic voice so the bars move, transcript lines on the lk.transcription topic, one show_project RPC and the
latency events the real worker publishes. Stop the real worker first, so only one agent joins.

Usage: uv run python scripts/stand_in_agent.py
"""

import asyncio
import json
import math
import time

from livekit import api, rtc

from live_agent.config import settings
from live_agent.knowledge import PROJECTS

SAMPLE_RATE = 24000
EXCHANGE = [
    ("agent", "Hey, I'm Huzaifah. I build voice agents. What would you like to know?", 2.4),
    ("user", "What's the predictive maintenance project about?", 1.6),
    (
        "agent",
        "It predicts engine failures across a SCANIA truck fleet and picks workshop visits by cost. "
        "It's on your screen now. On five thousand test trucks it saves twenty-six percent against no "
        "prediction.",
        4.5,
    ),
]
LATENCY = [
    [("end_of_turn", 380), ("model_first_audio", 520)],
    [("end_of_turn", 410), ("model_first_audio", 470)],
    [("end_of_turn", 350), ("model_first_audio", 610)],
    [("end_of_turn", 390), ("model_first_audio", 455)],
]


async def newest_room(lk: api.LiveKitAPI) -> str:
    for _ in range(60):
        rooms = (await lk.room.list_rooms(api.ListRoomsRequest())).rooms
        visits = sorted((r for r in rooms if r.name.startswith("visit-")), key=lambda r: r.creation_time)
        if visits:
            return visits[-1].name
        await asyncio.sleep(1)
    raise SystemExit("no visit room: start a conversation in the browser first")


async def speak(source: rtc.AudioSource, seconds: float) -> None:
    """A voice-like signal: a tone whose loudness rises and falls like syllables."""
    frame_ms = 20
    n = SAMPLE_RATE * frame_ms // 1000
    start = time.monotonic()
    t = 0
    while time.monotonic() - start < seconds:
        frame = rtc.AudioFrame.create(SAMPLE_RATE, 1, n)
        samples = frame.data  # already a view of int16 samples
        for i in range(n):
            x = (t + i) / SAMPLE_RATE
            envelope = 0.5 + 0.5 * math.sin(2 * math.pi * 3.3 * x)
            samples[i] = int(9000 * envelope * math.sin(2 * math.pi * (170 + 60 * math.sin(x)) * x))
        t += n
        await source.capture_frame(frame)


async def say(room: rtc.Room, who: str, text: str, visitor: str) -> None:
    writer = await room.local_participant.stream_text(
        topic="lk.transcription",
        attributes={"lk.transcription_final": "true", "lk.segment_id": f"seg-{time.time_ns()}"},
        sender_identity=visitor if who == "user" else None,
    )
    for word in text.split(" "):
        await writer.write(word + " ")
        await asyncio.sleep(0.05)
    await writer.aclose()


async def main() -> None:
    cfg = settings()
    async with api.LiveKitAPI(
        cfg.livekit_url.replace("ws", "http"), cfg.livekit_api_key, cfg.livekit_api_secret.get_secret_value()
    ) as lk:
        name = await newest_room(lk)
    token = (
        api.AccessToken(cfg.livekit_api_key, cfg.livekit_api_secret.get_secret_value())
        .with_identity("agent-stand-in")
        .with_kind("agent")
        .with_grants(api.VideoGrants(room_join=True, room=name, can_update_own_metadata=True))
        .to_jwt()
    )
    room = rtc.Room()
    await room.connect(cfg.livekit_url, token)
    visitor = next(iter(room.remote_participants))
    source = rtc.AudioSource(SAMPLE_RATE, 1)
    track = rtc.LocalAudioTrack.create_audio_track("agent-voice", source)
    await room.local_participant.publish_track(track, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE))

    async def state(s: str) -> None:
        await room.local_participant.set_attributes({"lk.agent.state": s})

    for kind, ms in [e for turn in LATENCY[:-1] for e in turn]:
        await room.local_participant.publish_data(json.dumps({"kind": kind, "ms": ms}), topic="latency")
    for who, text, seconds in EXCHANGE:
        if who == "agent":
            await state("thinking")
            await asyncio.sleep(0.5)
            if "screen" in text:
                payload = json.dumps(PROJECTS["predictive-maintenance"].card())
                await room.local_participant.perform_rpc(
                    destination_identity=visitor, method="show_project", payload=payload
                )
                for kind, ms in LATENCY[-1]:
                    await room.local_participant.publish_data(json.dumps({"kind": kind, "ms": ms}), topic="latency")
            await state("speaking")
            await asyncio.gather(speak(source, seconds), say(room, "agent", text, visitor))
        else:
            await state("listening")
            await say(room, "user", text, visitor)
            await asyncio.sleep(seconds)
    await state("speaking")
    await speak(source, 30)
    await room.disconnect()


if __name__ == "__main__":
    asyncio.run(main())

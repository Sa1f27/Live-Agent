"""Joins a room as a visitor with a token from the web service and reports what the agent does.

Usage: uv run python -m scripts.smoke_visit [seconds]
Needs OPEN_ACCESS=true, because it brings no prompt or key.
Checks the plumbing (token, dispatch, the agent joining, data and RPC) without a browser or a microphone.
"""

import asyncio
import json
import sys

from fastapi.testclient import TestClient
from livekit import rtc

from live_agent.server import app


async def main(seconds: float) -> None:
    session = TestClient(app).post("/api/session").json()
    room = rtc.Room()
    seen: list[str] = []

    @room.on("participant_connected")
    def _joined(p: rtc.RemoteParticipant) -> None:
        seen.append(f"joined: {p.identity} ({p.kind})")

    @room.on("data_received")
    def _data(packet: rtc.DataPacket) -> None:
        seen.append(f"data on {packet.topic}: {packet.data.decode()}")

    async def show_project(data: rtc.RpcInvocationData) -> str:
        seen.append(f"rpc show_project: {json.loads(data.payload)['title']}")
        return "ok"

    await room.connect(session["serverUrl"], session["token"])
    room.local_participant.register_rpc_method("show_project", show_project)
    print("connected to", session["room"])
    await asyncio.sleep(seconds)
    await room.disconnect()
    print("\n".join(seen) or "nothing happened")


if __name__ == "__main__":
    asyncio.run(main(float(sys.argv[1]) if len(sys.argv) > 1 else 8))

"""Places real SIP calls to the test phone and prints what the page would show, one line per event.

    docker compose --profile test up -d redis livekit sip phone      then start a worker against it
    OPEN_ACCESS=true uv run python -m scripts.check_calls person voicemail busy

Each case is a number the test phone knows (tests/phone/phone.py). What the phone heard is saved as a recording in
tests/phone/recordings. `cancel` hangs up from the page while the phone is still ringing;
`left` closes the page before the agent is there, so the phone must stay silent;
`no-carrier` dials a SIP address where nothing listens.
"""

import asyncio
import json
import sys
import time

from fastapi.testclient import TestClient
from livekit import rtc

from live_agent.phone import CARRIER, STATUS
from live_agent.server import app

CASES = {
    "person": "01",
    "voicemail": "02",
    "busy": "03",
    "declined": "04",
    "no-answer": "05",
    "silent": "06",
    "screener": "07",
    "menu": "08",
    "switched-off": "09",
    "screened-person": "10",
    "cancel": "05",
    "no-carrier": "01",
    "left": "05",
}
LINE = {"host": "phone.test", "caller_id": "+4930901820"}


async def check(case: str, client: TestClient, index: int, limit: float) -> None:
    started = time.monotonic()

    def show(what: str) -> None:
        print(f"{case:>15} {time.monotonic() - started:5.1f}s  {what}", flush=True)

    line = LINE | {"host": "phone.test:5099"} if case == "no-carrier" else LINE
    number = f"+4915123{index:02d}45{CASES[case]}"
    res = await asyncio.to_thread(client.post, "/api/call", json={"number": number, "consent": True, "line": line})
    if res.status_code != 200:
        return show(f"refused: {res.status_code} {res.text}")
    session, room, over = res.json(), rtc.Room(), asyncio.Event()

    @room.on("participant_attributes_changed")
    def _attributes(changed: dict[str, str], participant: rtc.Participant) -> None:
        for name in (STATUS, CARRIER, "sip.callStatus"):
            if changed.get(name):
                show(f"{name} = {changed[name]}")

    @room.on("data_received")
    def _data(packet: rtc.DataPacket) -> None:
        if packet.topic == "latency":
            event = json.loads(packet.data)
            show(f"{event['kind']} {event['ms']} ms")

    @room.on("disconnected")
    def _gone(*_: object) -> None:
        over.set()

    async def read(reader: rtc.TextStreamReader, who: str) -> None:
        text = (await reader.read_all()).strip()
        if text and (reader.info.attributes or {}).get("lk.transcription_final") != "false":
            show(f"{'phone' if who == 'caller' else 'agent'}: {text}")

    if case == "left":
        show("the page never joins: the phone must not ring")
        return
    tasks: set[asyncio.Task] = set()
    room.register_text_stream_handler("lk.transcription", lambda r, who: tasks.add(asyncio.create_task(read(r, who))))
    await room.connect(session["serverUrl"], session["token"])
    show("watching")
    if case == "cancel":
        await asyncio.sleep(6)
        agent = next(p.identity for p in room.remote_participants.values() if p.identity != "caller")
        show("hang up pressed")
        await room.local_participant.perform_rpc(destination_identity=agent, method="hang_up", payload="")
    try:
        await asyncio.wait_for(over.wait(), limit)
        show("over")
    except TimeoutError:
        show("STILL OPEN at the time limit")
        await room.disconnect()


async def main(cases: list[str]) -> None:
    client = TestClient(app)
    await asyncio.gather(*(check(case, client, i, 75) for i, case in enumerate(cases, 10)))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:] or list(CASES)))

"""A telephone for tests: a small SIP endpoint that takes the place of a carrier and whoever picks up.

LiveKit's SIP service dials it like any other trunk, so a test call uses the real path (SIP signalling, RTP audio at
8 kHz) without a carrier or a bill. The last two digits of the number decide what happens:

    01 a person answers and talks      02 voicemail      03 busy      04 declined      05 nobody answers
    06 someone answers, says nothing   07 a call screener, and nobody after it
    08 a phone menu      09 "this number is switched off"      10 a call screener, then the person

It speaks G.711 u-law, plays the recordings in voices/ and saves what it heard to $RECORDINGS/<number>.wav.
Standard library only.
"""

import asyncio
import os
import random
import re
import socket
import struct
import time
import wave
from pathlib import Path

VOICES = Path(__file__).parent / "voices"
RECORDINGS = Path(os.getenv("RECORDINGS", "/recordings"))
SIP_PORT = 5060
FRAME = 160  # 20 ms at 8 kHz
SILENCE = b"\xff" * FRAME

# Who answers: (recording, or None to stay silent). Each line after the first waits for the agent to finish.
ANSWERS: dict[str, list[str]] = {
    "01": ["hello", "question", "goodbye"],
    "02": ["voicemail"],
    "06": [],
    "07": ["screener"],
    "08": ["menu"],
    "09": ["unavailable"],
    "10": ["screener", "hello", "goodbye"],
}
REFUSALS = {"03": "486 Busy Here", "04": "603 Decline"}


def decode(byte: int) -> int:
    byte = ~byte & 0xFF
    magnitude = (((byte & 0x0F) << 3) + 0x84) << ((byte >> 4) & 7)
    return 0x84 - magnitude if byte & 0x80 else magnitude - 0x84


DECODE = [decode(b) for b in range(256)]


def encode(sample: int) -> int:
    sign, magnitude = (0x80, -sample) if sample < 0 else (0, sample)
    magnitude = min(magnitude, 32635) + 0x84
    exponent = magnitude.bit_length() - 8
    return ~(sign | exponent << 4 | (magnitude >> (exponent + 3)) & 0x0F) & 0xFF


def load(name: str) -> list[bytes]:
    with wave.open(str(VOICES / f"{name}.wav")) as wav:
        assert (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) == (8000, 1, 2)
        samples = struct.unpack(f"<{wav.getnframes()}h", wav.readframes(wav.getnframes()))
    data = bytes(encode(s) for s in samples)
    return [data[i : i + FRAME].ljust(FRAME, b"\xff") for i in range(0, len(data), FRAME)]


class Audio(asyncio.DatagramProtocol):
    """The RTP side of one call: plays one frame every 20 ms and keeps what arrives."""

    def __init__(self) -> None:
        self.heard: list[bytes] = []
        self.last_voice = 0.0  # when the agent was last audible
        self.queue: list[bytes] = []

    def connection_made(self, transport) -> None:
        self.transport = transport

    def datagram_received(self, data: bytes, addr) -> None:
        if len(data) <= 12 or data[1] & 0x7F != 0:  # u-law only
            return
        payload = data[12:]
        self.heard.append(payload)
        if max(abs(DECODE[b]) for b in payload) > 700:
            self.last_voice = time.monotonic()

    async def play(self, remote: tuple[str, int]) -> None:
        seq, stamp, ssrc = random.randrange(1 << 15), random.randrange(1 << 30), random.randrange(1 << 32)
        due = time.monotonic()
        while True:
            frame = self.queue.pop(0) if self.queue else SILENCE
            self.transport.sendto(struct.pack("!BBHII", 0x80, 0, seq & 0xFFFF, stamp, ssrc) + frame, remote)
            seq, stamp, due = seq + 1, stamp + FRAME, due + 0.02
            await asyncio.sleep(max(0, due - time.monotonic()))


class Phone(asyncio.DatagramProtocol):
    def __init__(self, ip: str) -> None:
        self.ip = ip
        self.calls: dict[str, asyncio.Task] = {}

    def connection_made(self, transport) -> None:
        self.transport = transport

    def datagram_received(self, data: bytes, addr) -> None:
        text = data.decode(errors="replace")
        head, _, body = text.partition("\r\n\r\n")
        first, *lines = head.split("\r\n")
        headers: dict[str, list[str]] = {}
        for line in lines:
            name, _, value = line.partition(":")
            headers.setdefault(name.strip().lower(), []).append(value.strip())
        call_id = headers.get("call-id", [""])[0]
        method = first.split(" ")[0]
        if method == "INVITE":
            if call_id not in self.calls:  # otherwise a retransmission
                self.calls[call_id] = asyncio.create_task(self.answer(first, headers, body, addr))
        elif method in ("BYE", "CANCEL"):
            self.reply("200 OK", headers, addr)
            if method == "CANCEL":
                print("stopped ringing", flush=True)
                self.reply(
                    "487 Request Terminated", {**headers, "cseq": [headers["cseq"][0].split()[0] + " INVITE"]}, addr
                )
            if task := self.calls.get(call_id):
                task.cancel()
        elif method == "OPTIONS":
            self.reply("200 OK", headers, addr)

    def reply(self, status: str, headers: dict[str, list[str]], addr, body: str = "") -> None:
        to = headers["to"][0]
        if "tag=" not in to:
            to += ";tag=test-phone"
        lines = [f"SIP/2.0 {status}", *(f"Via: {v}" for v in headers["via"])]
        lines += [f"Record-Route: {v}" for v in headers.get("record-route", [])]
        lines += [f"From: {headers['from'][0]}", f"To: {to}", f"Call-ID: {headers['call-id'][0]}"]
        lines += [f"CSeq: {headers['cseq'][0]}", f"Contact: <sip:phone@{self.ip}:{SIP_PORT}>"]
        if body:
            lines.append("Content-Type: application/sdp")
        lines += [f"Content-Length: {len(body)}", "", body]
        self.transport.sendto("\r\n".join(lines).encode(), addr)

    def bye(self, headers: dict[str, list[str]], addr) -> None:
        target = re.search(r"<?(sip:[^>;]+)", headers["contact"][0])[1]
        lines = [
            f"BYE {target} SIP/2.0",
            f"Via: SIP/2.0/UDP {self.ip}:{SIP_PORT};branch=z9hG4bK{random.randrange(1 << 40):x}",
            "Max-Forwards: 70",
            f"From: {headers['to'][0]};tag=test-phone",
            f"To: {headers['from'][0]}",
            f"Call-ID: {headers['call-id'][0]}",
            "CSeq: 1 BYE",
            "Content-Length: 0",
        ]
        self.transport.sendto(("\r\n".join(lines) + "\r\n\r\n").encode(), addr)

    async def answer(self, first: str, headers: dict[str, list[str]], body: str, addr) -> None:
        number = re.search(r"sip:\+?(\d+)", first)[1]
        kind = number[-2:]
        print(f"{number}: ringing", flush=True)
        self.reply("100 Trying", headers, addr)
        self.reply("180 Ringing", headers, addr)
        await asyncio.sleep(1.5)
        if kind in REFUSALS:
            print(f"{number}: {REFUSALS[kind]}", flush=True)
            return self.reply(REFUSALS[kind], headers, addr)
        if kind not in ANSWERS:
            return None  # rings until the caller gives up

        remote = (re.search(r"c=IN IP4 (\S+)", body)[1], int(re.search(r"m=audio (\d+)", body)[1]))
        loop = asyncio.get_running_loop()
        transport, audio = await loop.create_datagram_endpoint(Audio, local_addr=("0.0.0.0", 0))
        port = transport.get_extra_info("sockname")[1]
        sdp = (
            f"v=0\r\no=phone 1 1 IN IP4 {self.ip}\r\ns=-\r\nc=IN IP4 {self.ip}\r\nt=0 0\r\n"
            f"m=audio {port} RTP/AVP 0\r\na=rtpmap:0 PCMU/8000\r\na=ptime:20\r\na=sendrecv\r\n"
        )
        self.reply("200 OK", headers, addr, sdp)
        print(f"{number}: answered", flush=True)
        player = asyncio.create_task(audio.play(remote))
        try:
            await asyncio.sleep(0.7)
            for i, line in enumerate(ANSWERS[kind]):
                if i:
                    await self.agent_finished(audio)
                print(f"{number}: says {line}", flush=True)
                audio.queue.extend(load(line))
                while audio.queue:
                    await asyncio.sleep(0.05)
            await asyncio.sleep(45)  # the agent is expected to hang up
            print(f"{number}: hung up, the agent never did", flush=True)
            self.bye(headers, addr)
        except asyncio.CancelledError:
            print(f"{number}: the agent hung up", flush=True)
        finally:
            player.cancel()
            transport.close()
            self.save(number, audio.heard)

    async def agent_finished(self, audio: Audio) -> None:
        """Waits until the agent has said something and then been quiet for a moment."""
        asked = time.monotonic()
        while audio.last_voice < asked or time.monotonic() - audio.last_voice < 1.6:
            if time.monotonic() - asked > 30:
                return
            await asyncio.sleep(0.05)

    def save(self, number: str, heard: list[bytes]) -> None:
        RECORDINGS.mkdir(parents=True, exist_ok=True)
        samples = [DECODE[b] for b in b"".join(heard)]
        with wave.open(str(RECORDINGS / f"{number}.wav"), "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(8000)
            wav.writeframes(struct.pack(f"<{len(samples)}h", *samples))


async def main() -> None:
    ip = socket.gethostbyname(socket.gethostname())
    loop = asyncio.get_running_loop()
    await loop.create_datagram_endpoint(lambda: Phone(ip), local_addr=("0.0.0.0", SIP_PORT))
    print(f"test phone on {ip}:{SIP_PORT}", flush=True)
    await asyncio.Event().wait()


if __name__ == "__main__":
    asyncio.run(main())

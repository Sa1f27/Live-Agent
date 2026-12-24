# Live Agent

One voice agent, two ways to call it: in the browser over WebRTC, or on the phone over SIP. It answers questions about
my work the way I would, opens the project it is talking about on the page, and times every reply.

![The start page: call the agent in the browser or on your phone](docs/images/start.png)

| During a call | While the phone rings |
| --- | --- |
| ![Both voices drawn live, the project on screen and the time of the last reply](docs/images/call.png) | ![The page shows the phone ringing](docs/images/ringing.png) |

## What it does

- **Calls your phone.** Enter a number, and the agent dials it through a SIP trunk. The page follows the call live:
  ringing, answered, both voices, the transcript, and why it ended.
- **Knows who picked up.** A person gets the conversation. A voicemail gets one short message. A call screener is told
  who is calling. A phone menu gets a hang-up.
- **Talks in the browser.** Two engines to choose from: Gemini Live, one speech-to-speech model, or a cascade of
  Deepgram, an LLM and Cartesia.
- **Uses your own line.** A visitor can enter their own SIP details and model keys for one call. Nothing is saved.
- **Measures itself.** Every reply is timed from the end of the question to the first sound, with the time each stage
  took.
- **Says only what is true.** The facts live in one file (`live_agent/knowledge.py`). Salary, visas and future plans go
  to email. Behaviour tests check it.

## How it works

```
browser   POST /api/session ─> token for a new room ──────────── WebRTC ─┐
                                                                         ├─> LiveKit room <─> agent worker
phone     POST /api/call ─> checks ─> agent joins and dials ─ SIP trunk ─┘
                                      the page joins too, to watch
```

- **The agent joins before the phone rings**, so its models are ready for the first "hello".
- **Phone calls use the cascade.** Telling a person from a voicemail needs the words before the reply starts, and a
  speech-to-speech model does not offer that.
- **In the cascade the facts are in the prompt.** Looking a project up with a tool cost a second trip to the LLM and
  seconds of silence on the phone. The project's card opens when its name is spoken.
- **Private details travel sealed.** Phone numbers, SIP passwords and visitors' keys are encrypted on their way to the
  agent, work for two minutes and in one room only.

### What stops misuse

A form that calls any number attracts toll fraud and prank calls. Before anything is dialed, `live_agent/phone.py`
checks that the number exists, is an ordinary mobile or landline number in an allowed country, and has not asked to be
left alone. There are limits per visitor, per number, per day and for calls at the same time. If Redis is down, no call
is placed. "Don't call me again" on the phone is kept as a keyed hash, never as a number.

## Host it

| Part | Where | Settings it needs |
| --- | --- | --- |
| Website and API | Vercel | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `SEAL_KEY`, `SIP_TRUNK_ID`, `REDIS_URL` |
| Agent | LiveKit Cloud | `GOOGLE_API_KEY`, `SEAL_KEY`, `SIP_TRUNK_ID`, `REDIS_URL`, optional `RESEND_API_KEY`, `SUMMARY_TO` |

The agent can't run on Vercel: it stays connected for the whole call. LiveKit Cloud runs it from the `Dockerfile`.

1. Create a project on [LiveKit Cloud](https://cloud.livekit.io) and copy `.env.example` to `.env` with its URL and keys.
2. For calls from your own number, buy one from a carrier with SIP trunking (Twilio, Telnyx, Plivo), then register it:
   `uv run python -m scripts.create_trunk --address example.pstn.twilio.com --number +4930123456 --username me`
3. Deploy the agent: `lk agent create --secrets-file .env.agent`, with the agent's settings from the table in that file.
   Later: `lk agent deploy`.
4. Import the repository on Vercel and add the website's settings. `vercel.json` does the rest.

Without `SIP_TRUNK_ID` and `REDIS_URL` the site still works: browser calls, and phone calls on a visitor's own line.

Allow only the countries you need at the carrier too, and set a spending limit there. It is the last safety net.

## Run it locally

Needs Python 3.12 or 3.13, [uv](https://docs.astral.sh/uv/), Node 22 and Docker.

```bash
cp .env.example .env
uv sync --extra agent
cd web && npm ci && npm run build && cd ..

uv run python -m live_agent.worker dev                   # the agent
uv run uvicorn live_agent.server:app --port 8020         # the site, on http://localhost:8020
```

Or everything in Docker, with LiveKit and its SIP service on your own machine:

```bash
NODE_IP=192.168.1.20 docker compose up --build           # your machine's address on the network
```

Phone calls in Docker need `SEAL_KEY` in `.env`, like anywhere else.

The cascade's speech models run on LiveKit Inference. With a local LiveKit server they still need a LiveKit Cloud key
pair, in `LIVEKIT_INFERENCE_API_KEY` and `LIVEKIT_INFERENCE_API_SECRET`.

## Tests

```bash
uv run pytest --ignore tests/test_agent.py     # rules: tokens, sealing, limits, numbers, call results. No network.
uv run pytest tests/test_agent.py              # behaviour: an LLM judges what the agent says. Needs LLM_API_KEY.
```

**Real calls without a carrier.** `tests/phone/phone.py` is a small SIP phone. It picks up, talks, stays silent, plays a
voicemail, is busy or declines, depending on the number. `scripts/check_calls.py` places real SIP calls to it and
prints what the page would show:

```bash
NODE_IP=... docker compose --profile test up -d redis livekit sip phone
uv run python -m scripts.check_calls person voicemail busy
```

## Project structure

```
live_agent/
  server.py      the web service: tokens, calls, the built site
  job.py         what the web service tells the agent, sealed
  phone.py       who may be called, how often, and what a call's result means
  store.py       counters and the do-not-call list
  worker.py      the LiveKit agent: session, reply times, time limit
  dialer.py      one phone call, from dialing to a person on the line
  engines.py     Gemini Live, or the cascade
  assistant.py   what the agent says and the tools it uses
  knowledge.py   the facts
  summary.py     the summary emailed to me afterwards
api/index.py     the web service on Vercel
web/             the React site
tests/phone/     the test phone
```

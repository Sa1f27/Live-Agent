# Live Agent

One voice agent, two ways to call it: in the browser over WebRTC, or on the phone over SIP. You write the prompt and
bring an LLM key, and a phone line if it should call you. Every reply is timed.

**[Open the site](https://live-agent-xi.vercel.app)**, or [talk to my own agent](https://huzaifah-dev.vercel.app/voice) without a key.

![The start page: call the agent in the browser or on your phone](docs/images/start.png)

| Your setup | During a call | After a call |
| --- | --- | --- |
| ![The setup page: prompt, LLM key and phone line](docs/images/setup.png) | ![Both voices drawn live, with the time of the last reply](docs/images/call.png) | ![The end of a call: what was said, the call time and the typical reply time](docs/images/result.png) |

## What it does

- **Calls your phone.** Enter a number, and the agent dials it through a SIP trunk. The page follows the call live:
  ringing, answered, both voices, the transcript, and why it ended.
- **Knows who picked up.** Voicemail, IVR and call screener detection: a person gets the conversation, a voicemail gets
  one short message and a call screener is told who is calling. A phone menu (IVR) or a "this number is switched off"
  recording gets a hang-up.
- **Says why a call failed.** The page ends with the steps of the call in seconds, who or what picked up, and the
  carrier's own answer, like `486 Busy Here`.
- **Talks in the browser.** Two engines to choose from: Gemini Live, one speech-to-speech model, or a cascade of
  speech-to-text, an LLM and a voice.
- **Runs on your setup.** Your prompt, your LLM key and your SIP line, entered on one page. The key is checked before the
  call. Without them the call buttons lead to that page.
- **Stays honest.** Whatever the prompt says, a phone call opens with the agent saying that it is an AI, and a sentence
  that mentions a card number, a code or a password is replaced before it is spoken. Both are done in code, because a
  prompt can talk an LLM out of its rules.
- **Measures itself.** Every reply is timed from the end of the question to the first sound, with the time each stage
  took.

### Stacks

| Hears | Thinks | Speaks |
| --- | --- | --- |
| Gemini Live | Gemini Live | Gemini Live |
| Deepgram | OpenAI, `gpt-4.1-mini` | Cartesia |
| Deepgram | Google Gemini, `gemini-3.1-flash-lite` | Fish Audio |
| Deepgram | Anthropic Claude, `claude-haiku-5-5` | Cartesia |
| Inworld | DeepSeek, `deepseek-flash` | Inworld |

Any other model of the provider can be typed in. Gemini Live, the speech-to-speech engine, needs a Gemini key. To add a
provider with an OpenAI-compatible API, add it to `live_agent/providers.py`.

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
- **Private details travel sealed.** Prompts, phone numbers, SIP passwords and keys are encrypted on their way to the
  agent, work for two minutes and in one room only. They are never stored, and a call on a visitor's prompt is neither
  recorded nor summarised.
- **The history belongs to the visitor.** Past conversations are kept in their own browser for 7 days, not on a server.

### What stops misuse

A form that calls any number attracts toll fraud and prank calls. Before anything is dialed, `live_agent/phone.py`
checks that the number exists, is an ordinary mobile or landline number, and has not asked to be left alone. Your own
number only calls the countries you allow. There are limits per visitor, per number, per day and for calls at the same time. If Redis is down, no call
is placed. "Don't call me again" on the phone is kept as a keyed hash, never as a number.

## Host it

| Part | Where | Settings it needs |
| --- | --- | --- |
| Website and API | Vercel | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `SEAL_KEY`, `REDIS_URL` |
| Agent | LiveKit Cloud | `SEAL_KEY`, `REDIS_URL` |

The agent can't run on Vercel: it stays connected for the whole call. LiveKit Cloud runs it from the `Dockerfile`.

1. Create a project on [LiveKit Cloud](https://cloud.livekit.io) and copy `.env.example` to `.env` with its URL and keys.
2. Deploy the agent: `lk agent create --secrets-file .env.agent`, with the agent's settings from the table in that file.
   Later: `lk agent deploy`.
3. Import the repository on Vercel and add the website's settings. `vercel.json` does the rest.

Visitors pay for their LLM and their calls. Speech recognition, the voice and the agent's minutes run on your LiveKit
account, so a call ends after five minutes and there are limits per visitor and per day (`live_agent/config.py`).

### Let visitors try it without a key

The setup page has a button for it: ten times a day (`TRIALS_PER_DAY`, 0 turns it off), a visitor can try a prompt in the
browser on Gemini Live, with your key and for at most five minutes. There is also a limit per visitor and per month (`live_agent/config.py`).

### Run your own agent on it

With `OPEN_ACCESS=true`, on the website, anyone can talk to your agent on your keys, without a setup.

- **Who it is:** copy `live_agent/persona.toml`, change it, keep it out of the repository and hand it to the agent as a
  secret file: `lk agent deploy --secret-mount persona.toml --secrets PERSONA_FILE=/etc/secrets/persona.toml`
  A secret file can hold 16 KB. Split a longer one into `persona.toml.1of2` and `persona.toml.2of2` and mount both.
- **What it thinks with:** `GOOGLE_API_KEY` for Gemini Live. The other engine runs on LiveKit Inference.
- **Your phone number:** buy one from a carrier with SIP trunking (Twilio, Telnyx, Plivo) and register it:
  `uv run python -m scripts.create_trunk --address example.pstn.twilio.com --number +4930123456 --username me`
  Set the `SIP_TRUNK_ID` it prints for the website and the agent. Allow only the countries you need at the carrier too, and
  set a spending limit there. It is the last safety net.
- **A summary by email:** `RESEND_API_KEY` and `SUMMARY_TO`.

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

`SEAL_KEY` has to be in `.env` here too.

The cascade's speech models run on LiveKit Inference. With a local LiveKit server they still need a LiveKit Cloud key
pair, in `LIVEKIT_INFERENCE_API_KEY` and `LIVEKIT_INFERENCE_API_SECRET`.

## Tests

```bash
uv run pytest --ignore tests/test_agent.py     # rules: tokens, sealing, limits, numbers, call results. No network.
uv run pytest tests/test_agent.py              # behaviour: an LLM judges what the agent says. Needs LLM_API_KEY.
```

**Real calls without a carrier.** `tests/phone/phone.py` is a small SIP phone. It picks up, talks, stays silent, plays a
voicemail or a phone menu, is busy or declines, depending on the number. `scripts/check_calls.py` places real SIP calls to it and
prints what the page would show:

```bash
NODE_IP=... docker compose --profile test up -d redis livekit sip phone
OPEN_ACCESS=true uv run python -m scripts.check_calls person voicemail busy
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
  persona.py     who the agent is: a file, or the visitor's prompt
  persona.toml   the example persona
  providers.py   the LLM providers, and the check of a key
  summary.py     the summary emailed to you afterwards
api/index.py     the web service on Vercel
web/             the React site
tests/phone/     the test phone
```

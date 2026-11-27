# Live Agent

Talk to my voice agent in the browser: [huzaifah-dev.vercel.app/voice](https://huzaifah-dev.vercel.app/voice). It answers as me, about my work and projects, opens the project it is
talking about next to the conversation, and times every reply from the end of your sentence to its first sound.

![A real conversation: the agent speaking, the project it opened on screen, its reply time and the transcript](docs/images/call.png)

| The rest of the answer | Before a call |
| --- | --- |
| ![The transcript of a spoken conversation, each question above its answer](docs/images/conversation.png) | ![The landing page with one button to start talking](docs/images/landing.png) |

The screenshots are from a real spoken conversation on Gemini Live: the questions were spoken, the answers, the
project cards and the reply times are what the agent produced.

## What it does

- **Holds a voice conversation in the browser.** LiveKit Agents over WebRTC: echo cancellation, jitter buffering
  and packet-loss handling come with the transport. Mute, end, or type instead of speaking.
- **Shows what it is talking about.** When a project comes up, the agent calls `open_project`, which returns the
  project's facts and, over LiveKit RPC, opens its card in the browser while the agent talks about it.
- **Measures itself.** Every reply is timed from the end of the visitor's sentence to the agent's first sound, and
  the browser shows the latest reply, the median and the trend.
- **Says only what is true.** Facts live in one fact sheet (`live_agent/knowledge.py`) and reach the model through
  the instructions and the tool, not a pasted biography. Salary, visas and future plans go to email.
- **Hands off to email.** A recruiter can leave their name and email out loud; the agent reads the email back
  before `leave_contact` saves it. After the call the server emails me a short summary. No key is in the browser.

## How it works

```
browser (my portfolio's Voice page, or web/ here for development)
  -> POST /api/session      FastAPI: a 10-minute token for a fresh room, with the agent dispatched into it
  -> LiveKit room (WebRTC)  <-  agent worker (LiveKit Agents 1.9) joins and talks
                                 engine: Gemini Live, or STT + LLM + TTS
     <- RPC show_project    the project card the agent opened
     <- data "latency"      reply time per turn
```

**Two engines, one setting** (`ENGINE`):

| Engine | What runs | Why |
| --- | --- | --- |
| `realtime` (default) | Gemini Live hears and speaks in one model | Lowest latency, natural prosody, its own turn detection |
| `cascade` | Speech-to-text, an LLM (DeepSeek by default) and text-to-speech | Every stage swappable and measurable; LiveKit's semantic turn detector, adaptive interruption that resumes after a false one, and preemptive generation |
| `text` | The LLM alone, over typed messages | No voice keys needed: for development and for checking answers |

A conversation is capped at five minutes and the token service allows six conversations per visitor an hour, so a
free plan's agent minutes last.

## Tests

```
uv run pytest
```

- `tests/test_agent.py` runs the agent in text mode with LiveKit's test framework and an LLM judge: it opens the
  right project, quotes results exactly, doesn't invent numbers, keeps salary and plans for email, never pitches my
  employer's product, confirms an email before saving it, says yes to relocation and stays on topic. Needs
  `LLM_API_KEY`; skipped without it.
- `tests/test_service.py`: the room token (one room, the agent dispatched, ten minutes), the rate limit and the
  latency events.

CI runs both, lints, builds the web app and the Docker image, and scans the full history for secrets with gitleaks.

## Run it

Needs Python 3.12+, [uv](https://docs.astral.sh/uv/), Node 22 and Docker.

```bash
cp .env.example .env            # add GOOGLE_API_KEY (Gemini Live); never commit .env
uv sync
cd web && npm ci && cd ..

docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp livekit/livekit-server --dev   # local LiveKit
uv run python -m live_agent.worker dev                                                     # the agent
uv run uvicorn live_agent.server:app --port 8020                                           # tokens
cd web && npm run dev                                                                       # http://localhost:5173
```

`scripts/smoke_visit.py` joins a room without a browser to check the plumbing; `scripts/stand_in_agent.py` drives
the web app with a scripted agent when no model key is at hand.

## Project structure

```
live_agent/
  knowledge.py   the fact sheet: profile and projects
  assistant.py   instructions, open_project and leave_contact
  engines.py     realtime, cascade and text engines
  worker.py      the LiveKit agent: session, reply timing, time limit, summary
  server.py      room tokens, rate limit, serves the built app
  summary.py     the post-call summary email
web/             React app: call screen, project card, latency panel
tests/           behaviour and service tests
```

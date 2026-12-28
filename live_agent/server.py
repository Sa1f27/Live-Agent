"""The web service: starts conversations and serves the built web app. The LiveKit API secret never leaves this process.

POST /api/session  a browser conversation: a short-lived token for a fresh room with the agent dispatched into it.
POST /api/call     a phone call: the agent is dispatched to dial the number, and the page gets a token to watch.

Run locally with `uv run uvicorn live_agent.server:app --port 8020`.
"""

import asyncio
import logging
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Literal

import phonenumbers
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from livekit import api
from pydantic import BaseModel, Field

from .config import settings
from .job import Engine, Job, Line, pack
from .phone import DAY, HOUR, Refused, authorize, check_line
from .providers import PROVIDERS, Model, Rejected, Speech, check, check_speech
from .store import store

log = logging.getLogger("live-agent")

WEB = Path(__file__).resolve().parent.parent / "web" / "dist"
TOKEN_TTL = timedelta(minutes=10)

app = FastAPI(title="Live Agent", docs_url=None, redoc_url=None)


class Setup(BaseModel):
    """What a visitor brings: who the agent is, the LLM it thinks with and, if they like, its ears and voice."""

    prompt: str = Field(min_length=10, max_length=8000)
    model: Model
    speech: Speech | None = None


class SessionRequest(BaseModel):
    engine: Engine | None = None
    setup: Setup | None = None
    trial: str | None = Field(default=None, min_length=10, max_length=8000)  # a prompt to try on this site's key


class CallRequest(BaseModel):
    number: str = Field(max_length=32)
    consent: Literal[True]  # "this is my number and I want this call"
    setup: Setup | None = None
    line: Line | None = None


def client_ip(request: Request) -> str:
    """The visitor's address. Each trusted proxy appends the address it saw, so count from the right: everything
    further left is whatever the visitor chose to send."""
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    trusted = settings().trusted_proxies
    if trusted and len(hops) >= trusted:
        return hops[-trusted]
    return request.client.host if request.client else "unknown"


def from_this_site(request: Request) -> None:
    """Another website must not be able to start calls from its visitors' browsers."""
    if request.headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none"):
        raise HTTPException(403, "Start the call from this page.")


def room_token(room: str, *, speak: bool, job: Job | None = None) -> str:
    cfg = settings()
    token = (
        api.AccessToken(cfg.livekit_api_key, cfg.livekit_api_secret.get_secret_value())
        .with_identity(f"visitor-{uuid.uuid4().hex[:8]}")
        .with_name("Visitor")
        .with_ttl(TOKEN_TTL)
        .with_grants(
            api.VideoGrants(room_join=True, room=room, can_publish=speak, can_subscribe=True, can_publish_data=True)
        )
    )
    if job:
        dispatch = api.RoomAgentDispatch(agent_name=cfg.agent_name, metadata=pack(job, cfg.seal_key))
        token = token.with_room_config(api.RoomConfiguration(agents=[dispatch]))
    return token.to_jwt()


async def ongoing(lk: api.LiveKitAPI) -> list[str]:
    """The conversations going on now. One too many would wait for an agent that can't come, so it is refused."""
    names = [r.name for r in (await lk.room.list_rooms(api.ListRoomsRequest())).rooms]
    names = [n for n in names if n.startswith(("visit-", "call-"))]
    if len(names) >= settings().sessions_at_once:
        raise Refused(429, "All lines are busy right now. Try again in a few minutes.")
    return names


def livekit() -> api.LiveKitAPI:
    cfg = settings()
    return api.LiveKitAPI(
        cfg.livekit_url.replace("ws", "http", 1), cfg.livekit_api_key, cfg.livekit_api_secret.get_secret_value()
    )


async def allowed(request: Request, setup: Setup | None, engine: str | None = None) -> None:
    """Without open access a visitor needs a prompt and an LLM key that works. Checks are limited, so nobody
    can use this site to try out a list of stolen keys."""
    cfg = settings()
    if setup is None:
        if not cfg.open_access:
            raise HTTPException(422, "Add a prompt and an LLM key first.")
        return
    if cfg.seal_key is None:
        raise HTTPException(503, "This site isn't set up for visitors' own keys yet.")
    if engine == "realtime" and setup.model.provider != "gemini":
        raise HTTPException(422, "The single model is Gemini Live, so it needs a Gemini key.")
    if not await store().hit(f"check:{client_ip(request)}", 30, HOUR):
        raise HTTPException(429, "That's a lot of tries for one hour. Try again later.")
    try:
        await asyncio.gather(check(setup.model), check_speech(setup.speech or Speech()))
    except Rejected as rejected:
        raise HTTPException(422, str(rejected)) from None


async def count_trial(request: Request) -> None:
    """A visitor's prompt on this deployment's own key. The visitor's limit comes first, so one person who tries again
    and again doesn't use up everybody's."""
    cfg = settings()
    if not cfg.trials_on:
        raise HTTPException(422, "Add a prompt and an LLM key first.")
    if not await store().hit(f"trial:{client_ip(request)}", cfg.trials_per_visitor_day, DAY):
        raise HTTPException(429, "Your free trials for today are used up. Add your own key to continue.")
    if not (
        await store().hit("trial:day", cfg.trials_per_day, DAY)
        and await store().hit("trial:month", cfg.trials_per_month, 30 * DAY)
    ):
        raise HTTPException(429, "Today's free trials are used up. Add your own key, or try again tomorrow.")


@app.get("/api/options")
async def options() -> dict[str, object]:
    """What this deployment offers, so the page only shows what works."""
    cfg = settings()
    return {
        "openAccess": cfg.open_access,
        "trial": cfg.trials_on,
        "sharedLine": cfg.open_access and cfg.shared_line,
        "ownSetup": cfg.seal_key is not None,
        "countries": [{"code": c, "dial": phonenumbers.country_code_for_region(c)} for c in cfg.phone_countries],
        "providers": [{"id": name, **p.model_dump(exclude={"url", "extra"})} for name, p in PROVIDERS.items()],
        "engine": cfg.engine,
        "seconds": cfg.max_session_seconds,
    }


@app.post("/api/check")
async def check_setup(request: Request, body: Setup) -> dict[str, bool]:
    """Tells the setup page whether the key and the model work, before anyone presses call."""
    from_this_site(request)
    await allowed(request, body)
    return {"ok": True}


@app.post("/api/session")
async def new_session(request: Request, body: SessionRequest | None = None) -> dict[str, str]:
    from_this_site(request)
    cfg, body = settings(), body or SessionRequest()
    if not await store().hit(f"session:{client_ip(request)}", cfg.sessions_per_hour, HOUR):
        raise HTTPException(429, "That's a lot of conversations for one hour. Try again later.")
    if body.trial is None:
        await allowed(request, body.setup, body.engine or cfg.engine)
    try:
        async with livekit() as lk:
            await ongoing(lk)
    except Refused as refused:
        raise HTTPException(refused.status, str(refused)) from None
    except Exception:
        log.warning("couldn't count the conversations", exc_info=True)  # then let this one try
    if body.trial is not None:
        await count_trial(request)
    if not await store().hit("session:all", cfg.sessions_per_day, DAY):
        raise HTTPException(429, "Today's conversations are used up. Try again tomorrow.")
    room = f"visit-{uuid.uuid4().hex[:10]}"
    job = Job(engine=body.engine, room=room)
    if body.trial is not None:
        job.prompt, job.engine = body.trial, "realtime"
    elif body.setup:
        job.prompt, job.model, job.speech = body.setup.prompt, body.setup.model, body.setup.speech
    return {"serverUrl": cfg.browser_url, "token": room_token(room, speak=True, job=job), "room": room}


@app.post("/api/call")
async def new_call(request: Request, body: CallRequest) -> dict[str, str]:
    from_this_site(request)
    cfg = settings()
    if cfg.seal_key is None or (body.line is None and not (cfg.open_access and cfg.shared_line)):
        raise HTTPException(422, "Add your phone line first.")
    try:
        async with livekit() as lk:
            if sum(name.startswith("call-") for name in await ongoing(lk)) >= cfg.calls_at_once:
                raise Refused(429, "The line is busy with another call. Try again in a few minutes.")
            line = check_line(body.line) if body.line else None
            await allowed(request, body.setup)
            number = await authorize(cfg, store(), body.number, client_ip(request), own_line=line is not None)
            room = f"call-{uuid.uuid4().hex[:10]}"
            job = Job(channel="phone", room=room, number=number, line=line)
            if body.setup:
                job.prompt, job.model, job.speech = body.setup.prompt, body.setup.model, body.setup.speech
            await lk.agent_dispatch.create_dispatch(
                api.CreateAgentDispatchRequest(agent_name=cfg.agent_name, room=room, metadata=pack(job, cfg.seal_key))
            )
    except Refused as refused:
        raise HTTPException(refused.status, str(refused)) from None
    except HTTPException:
        raise
    except Exception:
        # Redis or LiveKit is down. Without the limits no call is placed.
        log.exception("call not placed")
        raise HTTPException(503, "The call couldn't be placed. Try again in a minute.") from None
    return {"serverUrl": cfg.browser_url, "token": room_token(room, speak=False), "room": room}


@app.get("/healthz")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "microphone=(self), camera=()")
    return response


if WEB.exists():
    app.mount("/assets", StaticFiles(directory=WEB / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        file = (WEB / path).resolve()
        if path and file.is_file() and WEB in file.parents:
            return FileResponse(file)
        # An unknown address gets the same page, which says so, with the right status.
        return FileResponse(
            WEB / "index.html", status_code=200 if path in ("", "setup", "history", "how", "build") else 404
        )
else:

    @app.get("/", include_in_schema=False)
    async def no_build() -> JSONResponse:
        return JSONResponse({"error": "web app not built: run `npm run build` in web/"}, status_code=503)

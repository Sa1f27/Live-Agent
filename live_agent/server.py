"""The web service: starts conversations and serves the built web app. The LiveKit API secret never leaves this process.

POST /api/session  a browser conversation: a short-lived token for a fresh room with the agent dispatched into it.
POST /api/call     a phone call: the agent is dispatched to dial the number, and the page gets a token to watch.

Run locally with `uv run uvicorn live_agent.server:app --port 8020`.
"""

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
from .job import Engine, Job, Keys, Line, pack
from .phone import HOUR, Refused, authorize, check_line
from .store import store

log = logging.getLogger("live-agent")

WEB = Path(__file__).resolve().parent.parent / "web" / "dist"
TOKEN_TTL = timedelta(minutes=10)

app = FastAPI(title="Live Agent", docs_url=None, redoc_url=None)


class SessionRequest(BaseModel):
    engine: Engine | None = None
    keys: Keys | None = None


class CallRequest(BaseModel):
    number: str = Field(max_length=32)
    consent: Literal[True]  # "this is my number and I want this call"
    line: Line | None = None
    keys: Keys | None = None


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


@app.get("/api/options")
async def options() -> dict[str, object]:
    """What this deployment offers, so the page only shows what works."""
    cfg = settings()
    countries = [{"code": c, "dial": phonenumbers.country_code_for_region(c)} for c in cfg.phone_countries]
    return {
        "sharedLine": cfg.shared_line,
        "ownLine": cfg.own_line,
        "countries": countries,
        "engine": cfg.engine,
        "seconds": cfg.max_session_seconds,
    }


@app.post("/api/session")
async def new_session(request: Request, body: SessionRequest | None = None) -> dict[str, str]:
    from_this_site(request)
    if not await store().hit(f"session:{client_ip(request)}", settings().sessions_per_hour, HOUR):
        raise HTTPException(429, "That's a lot of conversations for one hour. Try again later, or email me.")
    body = body or SessionRequest()
    if body.keys and not settings().own_line:
        raise HTTPException(503, "This site doesn't accept your own keys.")
    room = f"visit-{uuid.uuid4().hex[:10]}"
    token = room_token(room, speak=True, job=Job(engine=body.engine, room=room, keys=body.keys))
    return {"serverUrl": settings().browser_url, "token": token, "room": room}


@app.post("/api/call")
async def new_call(request: Request, body: CallRequest) -> dict[str, str]:
    from_this_site(request)
    cfg = settings()
    if not (cfg.own_line if body.line else cfg.shared_line) or (body.keys and not cfg.own_line):
        raise HTTPException(503, "Phone calls are off in this demo. Talk to the agent in the browser instead.")
    try:
        async with api.LiveKitAPI(
            cfg.livekit_url.replace("ws", "http", 1), cfg.livekit_api_key, cfg.livekit_api_secret.get_secret_value()
        ) as lk:
            rooms = (await lk.room.list_rooms(api.ListRoomsRequest())).rooms
            if sum(r.name.startswith("call-") for r in rooms) >= cfg.calls_at_once:
                raise Refused(429, "The line is busy with another call. Try again in a few minutes.")
            line = check_line(body.line) if body.line else None
            number = await authorize(cfg, store(), body.number, client_ip(request), own_line=line is not None)
            room = f"call-{uuid.uuid4().hex[:10]}"
            job = Job(channel="phone", room=room, number=number, line=line, keys=body.keys)
            await lk.agent_dispatch.create_dispatch(
                api.CreateAgentDispatchRequest(agent_name=cfg.agent_name, room=room, metadata=pack(job, cfg.seal_key))
            )
    except Refused as refused:
        raise HTTPException(refused.status, str(refused)) from None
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
        return FileResponse(WEB / "index.html")
else:

    @app.get("/", include_in_schema=False)
    async def no_build() -> JSONResponse:
        return JSONResponse({"error": "web app not built: run `npm run build` in web/"}, status_code=503)

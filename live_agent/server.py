"""The web service: hands each visitor a short-lived LiveKit token for a fresh room with the agent dispatched into
it, and serves the built web app. The LiveKit API secret never leaves this process.

Run locally with `uv run uvicorn live_agent.server:app --port 8020`.
"""

import time
import uuid
from collections import defaultdict, deque
from datetime import timedelta
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from livekit import api

from .config import settings

WEB = Path(__file__).resolve().parent.parent / "web" / "dist"
TOKEN_TTL = timedelta(minutes=10)

app = FastAPI(title="Live Agent", docs_url=None, redoc_url=None)
_recent: dict[str, deque[float]] = defaultdict(deque)


def client_ip(request: Request) -> str:
    # Behind Render's proxy the visitor's address is the first X-Forwarded-For entry.
    forwarded = request.headers.get("x-forwarded-for", "")
    return forwarded.split(",")[0].strip() or (request.client.host if request.client else "unknown")


def allow(ip: str, now: float | None = None) -> bool:
    """Sliding one-hour window per visitor. In memory: one instance is enough for a portfolio demo."""
    now = time.time() if now is None else now
    window = _recent[ip]
    while window and now - window[0] > 3600:
        window.popleft()
    if len(window) >= settings().sessions_per_hour:
        return False
    window.append(now)
    return True


def visitor_token(room: str, identity: str) -> str:
    cfg = settings()
    return (
        api.AccessToken(cfg.livekit_api_key, cfg.livekit_api_secret.get_secret_value())
        .with_identity(identity)
        .with_name("Visitor")
        .with_ttl(TOKEN_TTL)
        .with_grants(api.VideoGrants(room_join=True, room=room, can_publish=True, can_subscribe=True))
        .with_room_config(api.RoomConfiguration(agents=[api.RoomAgentDispatch(agent_name=cfg.agent_name)]))
        .to_jwt()
    )


@app.post("/api/session")
async def new_session(request: Request) -> dict[str, str]:
    if not allow(client_ip(request)):
        raise HTTPException(429, "That's a lot of conversations for one hour. Try again later, or email me.")
    room = f"visit-{uuid.uuid4().hex[:10]}"
    identity = f"visitor-{uuid.uuid4().hex[:8]}"
    return {"serverUrl": settings().livekit_url, "token": visitor_token(room, identity), "room": room}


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

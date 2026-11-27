# The agent worker, as LiveKit Cloud builds and runs it (`lk agent create` / `lk agent deploy`).
# The visitor's side lives in the portfolio (huzaifah-dev.vercel.app/voice); web/ here is the standalone dev app.

FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.3 /uv /bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY live_agent/ live_agent/

# Unprivileged user; model weights (VAD, turn detector) baked in so a new worker doesn't download them on start.
RUN useradd -m -u 10001 app && chown -R app /app
USER app
RUN python -m live_agent.worker download-files

CMD ["python", "-m", "live_agent.worker", "start"]

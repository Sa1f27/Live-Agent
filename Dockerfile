# One image, two commands: the web service (default) and the agent worker.
#   web:    docker run -p 8000:8000 --env-file .env live-agent
#   worker: docker run --env-file .env live-agent python -m live_agent.worker start

FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.3 /uv /bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PATH="/app/.venv/bin:$PATH"
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY live_agent/ live_agent/
COPY --from=web /web/dist web/dist

# Unprivileged user; model weights (VAD, turn detector) baked in so a new worker doesn't download them on start.
RUN useradd -m -u 10001 app && chown -R app /app
USER app
RUN python -m live_agent.worker download-files

EXPOSE 8000
CMD ["uvicorn", "live_agent.server:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]

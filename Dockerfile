# Two images from one file. The agent is the last stage, because LiveKit Cloud builds whatever comes last
# (`lk agent create` / `lk agent deploy`). The web service is `docker build --target web .`.

FROM python:3.13-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.13.3 /uv /bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
COPY pyproject.toml uv.lock ./
RUN useradd -m -u 10001 app

FROM node:22-slim AS site
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM base AS web
RUN uv sync --frozen --no-dev
COPY live_agent/ live_agent/
COPY --from=site /web/dist web/dist
USER app
EXPOSE 8020
CMD ["uvicorn", "live_agent.server:app", "--host", "0.0.0.0", "--port", "8020"]

FROM base AS agent
RUN uv sync --frozen --no-dev --extra agent
COPY live_agent/ live_agent/
USER app
CMD ["python", "-m", "live_agent.worker", "start"]

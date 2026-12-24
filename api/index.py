"""The web service on Vercel: vercel.json sends every /api request here, and Vercel serves the built site itself."""

import os

# Vercel is one proxy in front of this function and sets X-Forwarded-For itself, so the visitor's address is real.
os.environ.setdefault("TRUSTED_PROXIES", "1")

from live_agent.server import app  # noqa: E402

__all__ = ["app"]

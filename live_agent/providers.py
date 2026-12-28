"""The providers a visitor's key can be for: a short list of large ones, each LLM in one fixed stack.

Keys only ever go to these fixed addresses, never to one typed into a form. All the LLMs speak the OpenAI API, so one
client covers them."""

import asyncio
import difflib
from typing import Any, Literal

import aiohttp
from pydantic import BaseModel, Field

Name = Literal["openai", "gemini", "anthropic", "deepseek"]
Hears = Literal["deepgram", "inworld"]
Speaks = Literal["cartesia", "fishaudio", "inworld"]


class Provider(BaseModel):
    label: str
    url: str
    model: str  # suggested: quick to its first word, which matters more on a call than depth
    keys: str  # where to get a key
    hears: Hears = "deepgram"  # the two ends of its stack
    speaks: Speaks = "cartesia"
    extra: dict[str, Any] = {}  # added to every request


PROVIDERS: dict[Name, Provider] = {
    "openai": Provider(
        label="OpenAI",
        url="https://api.openai.com/v1",
        model="gpt-4.1-mini",
        keys="https://platform.openai.com/api-keys",
    ),
    "gemini": Provider(
        label="Google Gemini",
        url="https://generativelanguage.googleapis.com/v1beta/openai",
        model="gemini-3.1-flash-lite",
        keys="https://aistudio.google.com/apikey",
        speaks="fishaudio",
    ),
    "anthropic": Provider(
        label="Anthropic Claude",
        url="https://api.anthropic.com/v1",
        model="claude-haiku-5-5",
        keys="https://platform.claude.com/settings/keys",
    ),
    "deepseek": Provider(
        label="DeepSeek",
        url="https://api.deepseek.com",
        model="deepseek-flash",
        keys="https://platform.deepseek.com/api_keys",
        hears="inworld",
        speaks="inworld",
        extra={"thinking": {"type": "disabled"}},  # it thinks by default, a second of silence before each reply
    ),
}


class Model(BaseModel):
    """A visitor's own LLM, used for one conversation."""

    provider: Name
    name: str = Field(min_length=1, max_length=120)
    api_key: str = Field(min_length=8, max_length=400, repr=False)


class Speech(BaseModel):
    """A visitor's own keys for the two ends of the cascade. Without one, that end runs on this deployment's credit."""

    deepgram: str | None = Field(default=None, min_length=8, max_length=400, repr=False)
    cartesia: str | None = Field(default=None, min_length=8, max_length=400, repr=False)
    fishaudio: str | None = Field(default=None, min_length=8, max_length=400, repr=False)
    inworld: str | None = Field(default=None, min_length=8, max_length=400, repr=False)  # one key hears and speaks


class Rejected(Exception):
    """The provider doesn't accept the key or the model. The message is shown to the visitor."""


async def check(model: Model) -> None:
    """Asks the provider before a call starts, because with a bad key the agent would join and stay silent."""
    provider = PROVIDERS[model.provider]
    headers = {"Authorization": f"Bearer {model.api_key}"}
    path = "/models"
    if model.provider == "anthropic":
        headers = {"x-api-key": model.api_key, "anthropic-version": "2023-06-01"}
        path = "/models?limit=1000"
    listed: set[str] = set()
    try:
        async with (
            aiohttp.ClientSession(headers=headers, timeout=aiohttp.ClientTimeout(total=8)) as http,
            http.get(provider.url + path) as res,
        ):
            if res.status in (400, 401, 403):
                raise Rejected(f"{provider.label} rejected this API key. Check it and try again.")
            if res.status >= 300:
                return  # their problem, not the key's: let the call try
            listed = {str(m["id"]).removeprefix("models/") for m in (await res.json())["data"]}
    except (aiohttp.ClientError, TimeoutError, KeyError, TypeError, ValueError):
        return
    if listed and model.name not in listed:
        close = difflib.get_close_matches(model.name, sorted(listed), n=2, cutoff=0.4)
        hint = f"Try {' or '.join(close)}." if close else "Check the name."
        raise Rejected(f"{provider.label} has no model called {model.name} for this key. {hint}")


async def check_speech(speech: Speech) -> None:
    """The same question for the speech keys."""
    asked = [
        (
            speech.deepgram,
            "Deepgram",
            "https://api.deepgram.com/v1/projects",
            {"Authorization": f"Token {speech.deepgram}"},
        ),
        (
            speech.cartesia,
            "Cartesia",
            "https://api.cartesia.ai/voices?limit=1",
            {"Authorization": f"Bearer {speech.cartesia}", "Cartesia-Version": "2025-04-16"},
        ),
        (
            speech.fishaudio,
            "Fish Audio",
            "https://api.fish.audio/wallet/self/api-credit",
            {"Authorization": f"Bearer {speech.fishaudio}"},
        ),
        (
            speech.inworld,
            "Inworld",
            "https://api.inworld.ai/tts/v1/voices",
            {"Authorization": f"Basic {speech.inworld}"},
        ),
    ]

    async def ask(name: str, url: str, headers: dict[str, str]) -> None:
        try:
            async with http.get(url, headers=headers) as res:
                if res.status in (400, 401, 403):
                    raise Rejected(f"{name} rejected this API key. Check it and try again.")
        except (aiohttp.ClientError, TimeoutError):
            return  # their problem, not the key's

    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8)) as http:
        await asyncio.gather(*(ask(*entry) for key, *entry in asked if key))

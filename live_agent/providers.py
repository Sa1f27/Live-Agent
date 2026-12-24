"""The LLM providers a visitor's key can be for. Keys only ever go to these fixed addresses, never to one typed into a
form. All of them speak the OpenAI API, so one client covers them."""

from typing import Literal

import aiohttp
from pydantic import BaseModel, Field

Name = Literal["openai", "gemini", "anthropic", "deepseek", "groq", "xai", "mistral", "openrouter"]


class Provider(BaseModel):
    label: str
    url: str
    model: str  # suggested: quick to its first word, which matters more on a call than depth
    keys: str  # where to get a key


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
        model="deepseek-v4-flash",
        keys="https://platform.deepseek.com/api_keys",
    ),
    "groq": Provider(
        label="Groq",
        url="https://api.groq.com/openai/v1",
        model="openai/gpt-oss-120b",
        keys="https://console.groq.com/keys",
    ),
    "xai": Provider(label="xAI Grok", url="https://api.x.ai/v1", model="grok-4.3", keys="https://console.x.ai"),
    "mistral": Provider(
        label="Mistral",
        url="https://api.mistral.ai/v1",
        model="mistral-5-flash",
        keys="https://console.mistral.ai/api-keys",
    ),
    "openrouter": Provider(
        label="OpenRouter",
        url="https://openrouter.ai/api/v1",
        model="openai/gpt-4.1-mini",
        keys="https://openrouter.ai/settings/keys",
    ),
}


class Model(BaseModel):
    """A visitor's own LLM, used for one conversation."""

    provider: Name
    name: str = Field(min_length=1, max_length=120)
    api_key: str = Field(min_length=8, max_length=400, repr=False)


class Rejected(Exception):
    """The provider doesn't accept the key or the model. The message is shown to the visitor."""


async def check(model: Model) -> None:
    """Asks the provider before a call starts, because with a bad key the agent would join and stay silent."""
    provider = PROVIDERS[model.provider]
    headers = {"Authorization": f"Bearer {model.api_key}"}
    paths = ["/models"]
    if model.provider == "anthropic":
        headers = {"x-api-key": model.api_key, "anthropic-version": "2023-06-01"}
        paths = ["/models?limit=1000"]
    if model.provider == "openrouter":  # everyone may list its models, so the key is checked on its own
        paths = ["/key", "/models"]
    listed: set[str] = set()
    try:
        async with aiohttp.ClientSession(headers=headers, timeout=aiohttp.ClientTimeout(total=8)) as http:
            for path in paths:
                async with http.get(provider.url + path) as res:
                    if res.status in (400, 401, 403):
                        raise Rejected(f"{provider.label} rejected this API key. Check it and try again.")
                    if res.status >= 300:
                        return  # their problem, not the key's: let the call try
                    if path.startswith("/models"):
                        listed = {str(m["id"]).removeprefix("models/") for m in (await res.json())["data"]}
    except (aiohttp.ClientError, TimeoutError, KeyError, TypeError, ValueError):
        return
    if listed and model.name not in listed:
        raise Rejected(f"{provider.label} has no model called {model.name} for this key. Check the name.")

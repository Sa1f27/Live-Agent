"""Settings from the environment (and a .env file in development). Secrets are SecretStr so they never print."""

from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # LiveKit: the server (local or Cloud) and the key pair that signs room tokens.
    livekit_url: str = "ws://localhost:7880"
    livekit_api_key: str = "devkey"
    livekit_api_secret: SecretStr = SecretStr("secret")
    agent_name: str = "huzaifah"

    # Which engine answers: one speech-to-speech model; speech-to-text, an LLM and text-to-speech; or the LLM alone
    # over typed text (no voice keys needed, for development and for checking answers in the browser).
    engine: Literal["realtime", "cascade", "text"] = "realtime"

    # Realtime engine: Gemini Live.
    google_api_key: SecretStr | None = None
    realtime_model: str = "gemini-3.8-live"
    realtime_voice: str = "Enceladus"

    # Cascade engine. STT and TTS are LiveKit Inference descriptors (billed through LiveKit Cloud); the LLM is any
    # OpenAI-compatible endpoint, DeepSeek by default.
    cascade_stt: str = "deepgram/nova-3"
    cascade_tts: str = "cartesia/sonic-3"
    llm_base_url: str = "https://api.deepseek.com"
    llm_model: str = "deepseek-chat"
    llm_api_key: SecretStr | None = None

    # A conversation ends after this long, so one visitor can't use up the free agent minutes.
    max_session_seconds: int = 300

    # Post-call summary, emailed to me. Both keys optional: without them the summary is only logged.
    resend_api_key: SecretStr | None = None
    summary_to: str = "huzaif027@gmail.com"
    summary_from: str = "Live Agent <onboarding@resend.dev>"

    # Token service: new conversations per visitor (IP) per hour.
    sessions_per_hour: int = 6


@lru_cache
def settings() -> Settings:
    return Settings()

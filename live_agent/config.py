"""Settings from the environment (and a .env file in development). Secrets are SecretStr so they never print."""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # LiveKit: the server (local or Cloud) and the key pair that signs room tokens.
    livekit_url: str = "ws://localhost:7880"
    livekit_api_key: str = "devkey"
    livekit_api_secret: SecretStr = SecretStr("secret")
    # The address browsers use, when it differs from the one above (LiveKit in Docker). Empty: the same.
    public_livekit_url: str = ""
    agent_name: str = "huzaifah"

    # Which engine answers in the browser unless the visitor picks one: a single speech-to-speech model; speech-to-text,
    # an LLM and text-to-speech; or the LLM alone over typed text (no voice keys needed, for development and for
    # checking answers). Phone calls always run the cascade.
    engine: Literal["realtime", "cascade", "text"] = "realtime"

    # Realtime engine: Gemini Live.
    google_api_key: SecretStr | None = None
    realtime_model: str = "gemini-3.8-live"
    realtime_voice: str = "Enceladus"

    # Cascade engine. All three stages run on LiveKit Inference, billed through LiveKit Cloud, so its key pair is the
    # only one needed. LLM_API_KEY moves the LLM to any OpenAI-compatible endpoint instead.
    cascade_stt: str = "deepgram/nova-3"
    cascade_llm: str = "openai/gpt-4.1-mini"  # its first word comes twice as fast as gpt-4.1's
    cascade_tts: str = "cartesia/sonic-3"
    llm_base_url: str = "https://api.deepseek.com"
    llm_model: str = "deepseek-v4-flash"
    llm_api_key: SecretStr | None = None

    # A conversation ends after this long, so one visitor can't use up the free agent minutes.
    max_session_seconds: int = 300

    # Post-call summary, emailed to whoever runs this. Without both of these it is only logged. A call on
    # a visitor's own prompt is neither summarised nor logged.
    resend_api_key: SecretStr | None = None
    summary_to: str = ""
    summary_from: str = "Live Agent <onboarding@resend.dev>"

    # Web service: new conversations per visitor (IP) per hour, and how many proxies in front of it to trust when
    # reading that IP. 0 ignores X-Forwarded-For, which a visitor could otherwise forge to get past the limits.
    sessions_per_hour: int = 6
    sessions_per_day: int = 100  # all visitors together: agent minutes and speech models run on this account
    sessions_at_once: int = 5  # browser and phone together: what LiveKit's free plan runs at a time
    trusted_proxies: int = 0

    # A random secret, the same for the web service and the worker. Seals phone numbers and visitors' own details on
    # their way to the agent, and hashes numbers before they are counted.
    seal_key: SecretStr | None = None

    # False: visitors bring their own prompt, LLM key and, for the phone, SIP line. Needs SEAL_KEY only.
    # True: anyone may talk to the persona on this deployment's keys and be called from its number.
    open_access: bool = False

    # Conversations a day, all visitors together, with the visitor's prompt on this deployment's own Gemini key, so a
    # prompt can be tried without a key. In the browser only. 0 turns them off. Needs SEAL_KEY, and REDIS_URL too:
    # without Redis a serverless host forgets the counts.
    trials_per_day: int = 10
    trials_per_month: int = 120  # 600 of the 1,000 free agent minutes, if every one lasts the full five
    trials_per_visitor_day: int = 3

    # The shared phone line, for open access: visitors are called from this number. Off until the outbound trunk
    # (scripts/create_trunk.py prints its id), Redis for the limits and SEAL_KEY are all set.
    sip_trunk_id: str | None = None
    redis_url: SecretStr | None = None
    phone_countries: Annotated[list[str], NoDecode] = ["DE", "GB", "IN", "US"]
    ring_seconds: int = 30
    calls_per_visitor_hour: int = 3
    calls_per_number_day: int = 2
    calls_per_day: int = 30
    calls_at_once: int = 2

    @field_validator("phone_countries", mode="before")
    @classmethod
    def _split(cls, value: object) -> object:
        return [c.strip().upper() for c in value.split(",") if c.strip()] if isinstance(value, str) else value

    @field_validator("trials_per_day", mode="before")
    @classmethod
    def _not_a_number_is_ignored(cls, value: object) -> object:
        """A typing mistake in this setting must not take the whole site down: the standard number applies."""
        return int(str(value)) if str(value).strip().isdecimal() else 10

    @field_validator("sip_trunk_id", "redis_url", "seal_key", mode="before")
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        return value or None

    @property
    def browser_url(self) -> str:
        return self.public_livekit_url or self.livekit_url

    @property
    def trials_on(self) -> bool:
        return bool(self.trials_per_day and self.seal_key)

    @property
    def shared_line(self) -> bool:
        return bool(self.sip_trunk_id and self.redis_url and self.seal_key)


@lru_cache
def settings() -> Settings:
    return Settings()

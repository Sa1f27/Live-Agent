"""What the web service tells the agent worker about a conversation, carried as the job's metadata.

Metadata shows up in LiveKit's dashboard and logs, so anything private (a phone number, a visitor's own SIP password
or model key) travels sealed: encrypted with SEAL_KEY, valid for two minutes and only in the room it was made for.
Nothing is written to a database, so there is nothing to leak or to clean up.
"""

import base64
import hashlib
import json
from typing import Literal

from cryptography.fernet import Fernet, InvalidToken
from pydantic import BaseModel, Field, SecretStr, ValidationError

SEAL_SECONDS = 120

Engine = Literal["realtime", "cascade"]


class Line(BaseModel):
    """A visitor's own SIP line, used for one call."""

    host: str
    username: str = ""
    password: str = Field(default="", repr=False)
    caller_id: str


class Keys(BaseModel):
    """A visitor's own model keys, used for one conversation."""

    google_api_key: str = Field(default="", repr=False)
    llm_provider: Literal["deepseek", "openai", "groq"] = "deepseek"
    llm_api_key: str = Field(default="", repr=False)


class Job(BaseModel):
    channel: Literal["web", "phone"] = "web"
    engine: Engine | None = None  # None: whatever ENGINE says
    room: str | None = None
    number: str | None = Field(default=None, repr=False)
    line: Line | None = None  # None: the deployment's own trunk
    keys: Keys | None = None

    @property
    def private(self) -> bool:
        return bool(self.number or self.line or self.keys)


def _box(key: SecretStr) -> Fernet:
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(key.get_secret_value().encode()).digest()))


def pack(job: Job, key: SecretStr | None) -> str:
    """The metadata for a job."""
    if not job.private:
        return json.dumps({"engine": job.engine}) if job.engine else ""
    if key is None:
        raise ValueError("SEAL_KEY is needed to send private details to the agent")
    return _box(key).encrypt(job.model_dump_json().encode()).decode()


def unpack(metadata: str, key: SecretStr | None, room: str) -> Job | None:
    """The job, or None if the metadata was changed, is too old or was made for another room."""
    if not metadata:
        return Job()
    try:
        if metadata.startswith("{"):
            return Job(engine=json.loads(metadata).get("engine"))  # the only thing that travels in the open
        if key is None:
            return None
        job = Job.model_validate_json(_box(key).decrypt(metadata.encode(), ttl=SEAL_SECONDS))
    except (InvalidToken, ValidationError, ValueError):
        return None
    return job if job.room == room else None

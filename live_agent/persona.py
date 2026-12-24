"""Who the agent is: a persona file for the person who runs it, or the prompt a visitor wrote for their own call."""

import os
import tomllib
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel

DEFAULT = Path(__file__).with_name("persona.toml")


class Project(BaseModel):
    slug: str
    title: str
    summary: str
    facts: str
    image: str = ""
    links: dict[str, str] = {}

    def card(self) -> dict[str, object]:
        """What the browser shows while the agent talks about this project."""
        return self.model_dump(exclude={"facts"})


class Persona(BaseModel):
    name: str
    instructions: str
    greeting: str
    introduction: str  # how it says who is calling
    origin: str  # where the call was asked for
    email: str = ""  # contact details are only taken when there is someone to send them to
    projects: list[Project] = []
    visitors: bool = False  # written by a visitor, for one call

    def project(self, slug: str) -> Project | None:
        return next((p for p in self.projects if p.slug == slug), None)


@lru_cache
def host_persona() -> Persona:
    """The persona of whoever runs this deployment. A PERSONA_FILE that can't be read stops the worker at its start,
    so it never answers as someone else."""
    path = Path(os.getenv("PERSONA_FILE") or DEFAULT)
    return Persona.model_validate(tomllib.loads(path.read_text(encoding="utf-8")))


def visitor_persona(prompt: str) -> Persona:
    return Persona(
        name="Your agent",
        instructions=prompt,
        greeting="Start the conversation the way your instructions say, or with one short greeting if they don't.",
        introduction="an AI voice agent",
        origin="on the Live Agent website",
        visitors=True,
    )

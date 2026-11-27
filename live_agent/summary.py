"""After a conversation: a short summary for me, emailed through Resend. Runs on the server, so no key ever reaches
the browser (v1 sent a hard-coded key from the page, which let anyone trigger email)."""

import html
import logging

import httpx
from openai import AsyncOpenAI

from .assistant import Visit
from .config import Settings

log = logging.getLogger("live-agent")

PROMPT = """\
Summarise this conversation between a visitor and my voice agent (speaking as me) for my inbox, in at most four
short lines, plain text: who the visitor seems to be and what they wanted, the questions that mattered, anything
I should follow up on. No preamble. If it was only a greeting or a test, say so in one line."""


def transcript(turns: list[tuple[str, str]]) -> str:
    return "\n".join(f"{'Visitor' if role == 'user' else 'Agent'}: {text}" for role, text in turns)


async def summarise(cfg: Settings, turns: list[tuple[str, str]]) -> str:
    if not cfg.llm_api_key:
        return "(no LLM key set, so no summary)"
    client = AsyncOpenAI(api_key=cfg.llm_api_key.get_secret_value(), base_url=cfg.llm_base_url, timeout=30)
    reply = await client.chat.completions.create(
        model=cfg.llm_model,
        temperature=0.2,
        max_tokens=200,
        messages=[{"role": "system", "content": PROMPT}, {"role": "user", "content": transcript(turns)[:20000]}],
    )
    return (reply.choices[0].message.content or "").strip()


def render(summary: str, visit: Visit, turns: list[tuple[str, str]], seconds: float) -> str:
    rows = "".join(
        f"<p><b>{'Visitor' if role == 'user' else 'Agent'}:</b> {html.escape(text)}</p>" for role, text in turns
    )
    contact = visit.contact
    who = (
        f"<p><b>Contact:</b> {html.escape(contact['name'])}, {html.escape(contact['email'])}"
        f"{', ' + html.escape(contact['company']) if contact['company'] else ''}"
        f"{'. ' + html.escape(contact['note']) if contact['note'] else ''}</p>"
        if contact
        else ""
    )
    shown = f"<p><b>Projects shown:</b> {', '.join(visit.projects)}</p>" if visit.projects else ""
    return (
        f"<div style='font-family:system-ui,sans-serif;max-width:640px'>"
        f"<p style='white-space:pre-line'>{html.escape(summary)}</p>{who}{shown}"
        f"<p style='color:#666'>{round(seconds)} s, {len(turns)} turns</p><hr>{rows}</div>"
    )


async def send(cfg: Settings, visit: Visit, turns: list[tuple[str, str]], seconds: float) -> None:
    """Best effort: a failure is logged and never raised, the conversation is already over."""
    if not any(role == "user" for role, _ in turns):
        return  # nobody spoke: nothing to tell
    try:
        summary = await summarise(cfg, turns)
    except Exception as exc:
        log.warning("summary failed: %s", exc)
        summary = "(summary failed; transcript below)"
    log.info("conversation summary: %s", summary.replace("\n", " | "))
    if not cfg.resend_api_key:
        return
    subject = f"Live Agent: {visit.contact['name'] if visit.contact else 'a visitor'}, {len(turns)} turns"
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            res = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {cfg.resend_api_key.get_secret_value()}"},
                json={
                    "from": cfg.summary_from,
                    "to": [cfg.summary_to],
                    "subject": subject,
                    "html": render(summary, visit, turns, seconds),
                    **({"reply_to": visit.contact["email"]} if visit.contact else {}),
                },
            )
        res.raise_for_status()
    except Exception as exc:
        log.warning("summary email failed: %s", exc)

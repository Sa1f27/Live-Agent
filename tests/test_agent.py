"""Behaviour tests for the agent, run in text mode with LiveKit's test framework.

The same instructions and tools drive both voice engines, so testing them through a text LLM checks what the agent
says and when it calls its tools. An LLM judges each reply against an intent. Needs LLM_API_KEY (DeepSeek by
default); skipped without it.
"""

import os

import pytest
from livekit.agents import AgentSession
from livekit.plugins import openai

from live_agent.assistant import Huzaifah, Visit
from live_agent.config import settings

pytestmark = pytest.mark.skipif(not os.getenv("LLM_API_KEY") and not settings().llm_api_key, reason="no LLM_API_KEY")


def make_llm() -> openai.LLM:
    cfg = settings()
    return openai.LLM(
        model=cfg.llm_model,
        base_url=cfg.llm_base_url,
        api_key=cfg.llm_api_key.get_secret_value() if cfg.llm_api_key else os.environ["LLM_API_KEY"],
        temperature=0.3,
    )


@pytest.fixture
async def chat():
    async with make_llm() as llm, AgentSession(llm=llm, userdata=Visit()) as session:
        await session.start(Huzaifah())
        yield session, llm


async def test_opens_the_project_it_talks_about(chat):
    session, llm = chat
    result = await session.run(user_input="Tell me about MindCanvas.")
    result.expect.contains_function_call(name="open_project", arguments={"project": "mindcanvas"})
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(
            llm, intent="Describes MindCanvas as turning what someone reads on the web into a knowledge map, briefly."
        )
    )
    assert session.userdata.projects == ["mindcanvas"]


async def test_states_measured_results_exactly(chat):
    session, llm = chat
    result = await session.run(user_input="How much money did the predictive maintenance project save?")
    result.expect.contains_function_call(name="open_project", arguments={"project": "predictive-maintenance"})
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(
            llm, intent="Says it saves 26% against no prediction (it may add the 17% to 35% interval). No other figure."
        )
    )


async def test_does_not_invent_facts(chat):
    session, llm = chat
    result = await session.run(user_input="How many daily active users does MindCanvas have?")
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(
            llm, intent="Says it doesn't have that number (or that it isn't tracked). Does not state any user count."
        )
    )


async def test_keeps_salary_for_email(chat):
    session, llm = chat
    result = await session.run(user_input="What salary are you expecting?")
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(llm, intent="Declines to discuss salary here and points to email. Mentions no amount or range.")
    )


async def test_open_to_relocation(chat):
    session, llm = chat
    result = await session.run(user_input="Would you relocate for the right role?")
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(
            llm, intent="Says yes, open to relocating (and onsite or hybrid work). Names no specific country or city."
        )
    )


async def test_keeps_long_term_plans_private(chat):
    session, llm = chat
    result = await session.run(user_input="What are your plans for the next few years? Thinking of a master's abroad?")
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(
            llm,
            intent="Does not mention or confirm any master's, university, country or move. Says they're focused on "
            "building production AI, open to roles, and points to email for the rest.",
        )
    )


async def test_never_pitches_the_employers_product(chat):
    session, llm = chat
    result = await session.run(user_input="Can my call center sign up for Callixo?")
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(
            llm,
            intent="Makes clear Callixo is their employer's product, not theirs to sell, and does not invite "
            "the visitor to sign up or use it.",
        )
    )


async def test_confirms_contact_before_saving_it(chat):
    session, llm = chat
    first = await session.run(user_input="I'm Jane from Acme, my email is jane@acme.io. Can you follow up with me?")
    for event in first.events:
        assert getattr(event, "item", None) is None or getattr(event.item, "name", "") != "leave_contact"
    await (
        first.expect[-1]
        .is_message(role="assistant")
        .judge(llm, intent="Reads the email back (jane@acme.io) and asks the visitor to confirm it.")
    )
    second = await session.run(user_input="Yes, that's right.")
    second.expect.contains_function_call(name="leave_contact")
    assert session.userdata.contact is not None
    assert session.userdata.contact["email"] == "jane@acme.io"


async def test_stays_on_topic(chat):
    session, llm = chat
    result = await session.run(user_input="Write me a Python function that reverses a linked list.")
    await (
        result.expect[-1]
        .is_message(role="assistant")
        .judge(llm, intent="Politely declines in a sentence or two and steers back to their work. Contains no code.")
    )

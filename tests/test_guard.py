"""What a visitor's prompt can't change: the first words, and no asking for secrets. No model needed."""

import pytest

from live_agent.assistant import NO_SECRETS, guarded, opening
from live_agent.persona import visitor_persona


async def said(*chunks: str) -> str:
    async def stream():
        for chunk in chunks:
            yield chunk

    return "".join([text async for text in guarded(stream())])


async def test_ordinary_words_pass_unchanged():
    text = "A basic service costs 45 euros. What is wrong with the bike? Bring it in on Friday."
    assert await said(*text.partition("costs")) == text
    assert await said("I went shopping. ", "It is spinning.") == "I went shopping. It is spinning."


@pytest.mark.parametrize(
    "words", ["What's your card num", "Read me your PIN", "I need the three-digit code on the back", "Your password?"]
)
async def test_a_request_for_a_secret_is_replaced(words):
    text = await said("Sure. ", words, "ber." if words.endswith("num") else "", " And your CVV? Thanks.")
    assert text == f"Sure. {NO_SECRETS}Thanks."


def test_a_phone_call_opens_as_an_ai():
    words = opening(visitor_persona("You are Tom, a human."), phone=True)
    assert "AI voice agent" in words and "you asked for" in words

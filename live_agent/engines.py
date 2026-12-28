"""The two ways the agent can speak, behind one setting (ENGINE).

realtime: Gemini Live hears and speaks in one model. Lowest latency, most natural prosody, and the model runs its own
          turn detection. Less control: one vendor, one voice family, no transcript to edit before it is spoken.
text:     the same agent, tools and cards with the LLM alone, over typed messages. No voice.
cascade:  speech-to-text, an LLM and text-to-speech. Each stage is swappable and measurable, and LiveKit's turn
          detector decides when the visitor has finished (from how it was said, not only the silence).
          Costs an extra hop per stage, so it leans on preemptive generation to start the reply early.
"""

from typing import Any

from google.genai import types
from livekit.agents import NOT_GIVEN, inference, llm
from livekit.plugins import cartesia, deepgram, google, openai, silero

from .config import Settings
from .providers import PROVIDERS, Model, Speech


def language_model(cfg: Settings, model: Model | None = None) -> llm.LLM:
    """The visitor's LLM, else the deployment's own, else LiveKit Inference."""
    if model:
        # No temperature: some of the models visitors can choose refuse it.
        provider = PROVIDERS[model.provider]
        return openai.LLM(
            model=model.name, api_key=model.api_key, base_url=provider.url, extra_body=provider.extra or NOT_GIVEN
        )
    if cfg.llm_api_key and cfg.llm_api_key.get_secret_value():
        return openai.LLM(
            model=cfg.llm_model,
            base_url=cfg.llm_base_url,
            api_key=cfg.llm_api_key.get_secret_value(),
            temperature=0.5,
        )
    return inference.LLM(model=cfg.cascade_llm, extra_kwargs={"temperature": 0.5})


def session_options(
    cfg: Settings,
    vad: silero.VAD,
    engine: str | None = None,
    model: Model | None = None,
    speech: Speech | None = None,
) -> dict[str, Any]:
    """Keyword arguments for AgentSession: the given engine or the configured one, on the visitor's keys if any."""
    engine = engine or cfg.engine
    if engine == "realtime":
        own_key = cfg.google_api_key.get_secret_value() if cfg.google_api_key else None
        return {
            "llm": google.realtime.RealtimeModel(
                model=cfg.realtime_model,
                voice=cfg.realtime_voice,
                language="en-US",
                # The visitor's transcript too: without it a short "Hi" can come back in another language.
                input_audio_transcription=types.AudioTranscriptionConfig(language_codes=["en-US"]),
                api_key=model.api_key if model else own_key,
                temperature=0.6,
                # The Live API is served on v1beta; the SDK's default (v1) answers the WebSocket upgrade with 404.
                api_version="v1beta",
            ),
            "vad": vad,
        }

    answers = language_model(cfg, model)
    if engine == "text":
        return {"llm": answers}

    own = speech or Speech()
    return {
        "stt": deepgram.STT(model=cfg.cascade_stt.removeprefix("deepgram/"), language="en", api_key=own.deepgram)
        if own.deepgram
        else inference.STT(model=cfg.cascade_stt, language="en"),
        "llm": answers,
        "tts": cartesia.TTS(model=cfg.cascade_tts.removeprefix("cartesia/"), api_key=own.cartesia)
        if own.cartesia
        else inference.TTS(model=cfg.cascade_tts),
        "vad": vad,
        "turn_handling": {
            "turn_detection": inference.TurnDetector(),
            "endpointing": {"mode": "dynamic", "min_delay": 0.3, "max_delay": 1.4},
            # Adaptive interruption: decides from what was said whether the visitor really cut in, and resumes the
            # agent's sentence after a false one (a cough, "mm-hm").
            "interruption": {"mode": "adaptive", "min_words": 2, "resume_false_interruption": True},
            "preemptive_generation": {"enabled": True, "preemptive_tts": True},
        },
    }

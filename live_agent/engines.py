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
from livekit.plugins import google, openai, silero

from .config import Settings
from .job import Keys

# Where a visitor's own LLM key may be sent: fixed addresses, never one typed into a form.
PROVIDERS = {
    "deepseek": ("https://api.deepseek.com", "deepseek-chat"),
    "openai": (None, "gpt-4.1-mini"),
    "groq": ("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"),
}


def language_model(cfg: Settings, keys: Keys | None = None) -> llm.LLM:
    """The visitor's LLM key, else mine, else LiveKit Inference."""
    if keys and keys.llm_api_key:
        base_url, model = PROVIDERS[keys.llm_provider]
        return openai.LLM(model=model, api_key=keys.llm_api_key, temperature=0.5, base_url=base_url or NOT_GIVEN)
    if cfg.llm_api_key and cfg.llm_api_key.get_secret_value():
        return openai.LLM(
            model=cfg.llm_model,
            base_url=cfg.llm_base_url,
            api_key=cfg.llm_api_key.get_secret_value(),
            temperature=0.5,
        )
    return inference.LLM(model=cfg.cascade_llm, extra_kwargs={"temperature": 0.5})


def session_options(
    cfg: Settings, vad: silero.VAD, engine: str | None = None, keys: Keys | None = None
) -> dict[str, Any]:
    """Keyword arguments for AgentSession: the given engine or the configured one, on the visitor's keys if any."""
    engine = engine or cfg.engine
    keys = keys or Keys()
    if engine == "realtime":
        return {
            "llm": google.realtime.RealtimeModel(
                model=cfg.realtime_model,
                voice=cfg.realtime_voice,
                language="en-US",
                # The visitor's transcript too: without it a short "Hi" can come back in another language.
                input_audio_transcription=types.AudioTranscriptionConfig(language_codes=["en-US"]),
                api_key=keys.google_api_key or (cfg.google_api_key.get_secret_value() if cfg.google_api_key else None),
                temperature=0.6,
                # The Live API is served on v1beta; the SDK's default (v1) answers the WebSocket upgrade with 404.
                api_version="v1beta",
            ),
            "vad": vad,
        }

    model = language_model(cfg, keys)
    if engine == "text":
        return {"llm": model}

    return {
        "stt": inference.STT(model=cfg.cascade_stt, language="en"),
        "llm": model,
        "tts": inference.TTS(model=cfg.cascade_tts),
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

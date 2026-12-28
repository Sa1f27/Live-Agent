"""Fast tests that need no model and no network: the web service, the sealed job details and the latency events."""

import base64
import json
import time
from types import SimpleNamespace

import pytest
from aiohttp import web
from aiohttp.test_utils import TestServer
from fastapi.testclient import TestClient
from livekit import rtc
from livekit.agents import llm, metrics, stt, tts
from pydantic import SecretStr

from live_agent import job as jobs
from live_agent import providers, server
from live_agent.config import Settings, settings
from live_agent.engines import session_options
from live_agent.job import Job, Line, pack, unpack
from live_agent.persona import host_persona, read
from live_agent.phone import Status
from live_agent.providers import PROVIDERS, Model, Rejected, Speech
from live_agent.store import MemoryStore
from live_agent.worker import broken, latency_event, visitor_waits

KEY = SecretStr("a-test-key")
NUMBER = "+4915123456789"
SETUP = {
    "prompt": "You are the front desk of a bike shop.",
    "model": {"provider": "openai", "name": "gpt-4.1-mini", "api_key": "sk-mine-123"},
}
LINE = {"host": "example.pstn.twilio.com", "username": "me", "password": "hunter2", "caller_id": "+4930901820"}


def claims(token: str) -> dict:
    body = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))


class FakeLiveKit:
    """Stands in for LiveKit's API: remembers what was dispatched."""

    rooms: list[str] = []
    dispatched: list = []

    def __init__(self, *_: object) -> None:
        self.room = self.agent_dispatch = self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_: object) -> None: ...

    async def list_rooms(self, _: object):
        return SimpleNamespace(rooms=[SimpleNamespace(name=n) for n in self.rooms])

    async def create_dispatch(self, request) -> None:
        self.dispatched.append(request)


@pytest.fixture
def site(monkeypatch):
    """The web service with chosen settings, an empty store, no LiveKit and providers that accept every key but one."""

    async def fake_check(model: Model) -> None:
        if model.api_key == "wrong-key":
            raise Rejected("OpenAI rejected this API key.")

    async def fake_check_speech(speech: Speech) -> None:
        if "wrong-key" in speech.model_dump().values():
            raise Rejected("Deepgram rejected this API key.")

    def make(**overrides) -> TestClient:
        defaults = {
            "open_access": True,
            "seal_key": KEY,
            "sip_trunk_id": "ST_test",
            "redis_url": SecretStr("redis://unused"),
        }
        cfg, fresh = Settings(_env_file=None, **{**defaults, **overrides}), MemoryStore()
        monkeypatch.setattr(server, "settings", lambda: cfg)
        monkeypatch.setattr(server, "store", lambda: fresh)
        monkeypatch.setattr(server, "check", fake_check)
        monkeypatch.setattr(server, "check_speech", fake_check_speech)
        monkeypatch.setattr(server.api, "LiveKitAPI", FakeLiveKit)
        FakeLiveKit.rooms, FakeLiveKit.dispatched = [], []
        return TestClient(server.app)

    return make


def test_a_browser_token_joins_one_fresh_room_and_brings_the_agent(site):
    data = site().post("/api/session", json={"engine": "cascade"}).json()
    c = claims(data["token"])
    assert c["video"]["room"] == data["room"] and c["video"]["roomJoin"] is True
    assert "roomAdmin" not in c["video"] and "roomCreate" not in c["video"]
    assert c["roomConfig"]["agents"] == [{"agentName": settings().agent_name, "metadata": '{"engine": "cascade"}'}]
    assert c["exp"] - c["nbf"] <= 600


def test_a_session_needs_no_body_with_open_access(site):
    c = claims(site().post("/api/session").json()["token"])
    assert c["roomConfig"]["agents"] == [{"agentName": settings().agent_name}]


def test_sessions_are_limited_per_visitor(site):
    client = site(sessions_per_hour=2, trusted_proxies=1)
    first, second = {"X-Forwarded-For": "1.1.1.1"}, {"X-Forwarded-For": "2.2.2.2"}
    assert [client.post("/api/session", headers=first).status_code for _ in range(3)] == [200, 200, 429]
    assert client.post("/api/session", headers=second).status_code == 200


def test_a_forged_address_does_not_get_past_the_limit(site):
    client = site(sessions_per_hour=1, trusted_proxies=1)
    codes = [
        client.post("/api/session", headers={"X-Forwarded-For": f"9.9.9.{i}, 1.1.1.1"}).status_code for i in range(2)
    ]
    assert codes == [200, 429]


def test_another_website_cannot_start_calls(site):
    headers = {"Sec-Fetch-Site": "cross-site"}
    assert site().post("/api/session", headers=headers).status_code == 403
    body = {"number": NUMBER, "consent": True}
    assert site().post("/api/call", headers=headers, json=body).status_code == 403


def test_a_call_dispatches_the_agent_and_lets_the_page_watch_only(site):
    data = site().post("/api/call", json={"number": "+49 1512 3456789", "consent": True}).json()
    video = claims(data["token"])["video"]
    assert video["room"] == data["room"] and video["canPublish"] is False and video["canSubscribe"] is True
    (request,) = FakeLiveKit.dispatched
    assert request.room == data["room"] and "15123456789" not in request.metadata
    job = unpack(request.metadata, KEY, data["room"])
    assert job and job.channel == "phone" and job.number == NUMBER and job.line is None


def test_a_call_needs_consent(site):
    client = site()
    assert client.post("/api/call", json={"number": NUMBER}).status_code == 422
    assert client.post("/api/call", json={"number": NUMBER, "consent": False}).status_code == 422
    assert not FakeLiveKit.dispatched


def test_without_open_access_a_visitor_brings_the_prompt_and_the_key(site):
    client = site(open_access=False)
    options = client.get("/api/options").json()
    assert options["openAccess"] is False and options["sharedLine"] is False and options["ownSetup"] is True
    assert client.post("/api/session").status_code == 422
    assert client.post("/api/session", json={"engine": "cascade"}).status_code == 422
    data = client.post("/api/session", json={"engine": "cascade", "setup": SETUP}).json()
    metadata = claims(data["token"])["roomConfig"]["agents"][0]["metadata"]
    assert "sk-mine" not in metadata and "bike" not in metadata
    job = unpack(metadata, KEY, data["room"])
    assert job and job.prompt == SETUP["prompt"] and job.model and job.model.api_key == "sk-mine-123"


def test_a_trial_needs_a_prompt_but_no_key_and_has_limits(site):
    client = site(open_access=False, trials_per_day=4, trials_per_visitor_day=2, trusted_proxies=1)
    assert client.get("/api/options").json()["trial"] is True

    def start(visitor: str, **body: str):
        body = body or {"trial": "You are a front desk."}
        return client.post("/api/session", json=body, headers={"X-Forwarded-For": visitor})

    assert start("1.1.1.1", engine="realtime").status_code == 422  # no prompt, no key
    first = start("1.1.1.1").json()
    metadata = claims(first["token"])["roomConfig"]["agents"][0]["metadata"]
    job = unpack(metadata, KEY, first["room"])
    assert "front desk" not in metadata
    assert job and job.prompt == "You are a front desk." and job.engine == "realtime" and job.model is None
    assert [start("1.1.1.1").status_code for _ in range(2)] == [200, 429]
    assert [start("2.2.2.2").status_code for _ in range(2)] == [200, 200]
    everyone = start("3.3.3.3")
    assert everyone.status_code == 429 and "Today's free trials" in everyone.json()["detail"]
    assert site(trials_per_day="not a number").get("/api/options").json()["trial"] is True  # and not an outage
    off = site(open_access=False, trials_per_day=0)
    assert off.get("/api/options").json()["trial"] is False
    assert off.post("/api/session", json={"trial": "You are a front desk."}).status_code == 422


def test_without_open_access_a_call_needs_the_visitors_agent_and_line(site):
    client = site(open_access=False)
    body = {"number": NUMBER, "consent": True}
    assert client.post("/api/call", json=body).status_code == 422
    assert client.post("/api/call", json=body | {"setup": SETUP}).status_code == 422  # never on the site's own number
    assert client.post("/api/call", json=body | {"line": LINE}).status_code == 422
    assert not FakeLiveKit.dispatched
    res = client.post("/api/call", json=body | {"setup": SETUP, "line": LINE})
    (request,) = FakeLiveKit.dispatched
    assert not any(secret in request.metadata for secret in ("hunter2", "twilio", "sk-mine", "bike"))
    job = unpack(request.metadata, KEY, res.json()["room"])
    assert job and job.line and job.line.password == "hunter2" and job.prompt == SETUP["prompt"]


def test_a_key_the_provider_rejects_stops_before_the_call(site):
    client = site(open_access=False)
    wrong = {**SETUP, "model": {**SETUP["model"], "api_key": "wrong-key"}}
    assert client.post("/api/check", json=SETUP).json() == {"ok": True}
    for path, body in (
        ("/api/check", wrong),
        ("/api/session", {"engine": "cascade", "setup": wrong}),
        ("/api/call", {"number": NUMBER, "consent": True, "setup": wrong, "line": LINE}),
    ):
        res = client.post(path, json=body)
        assert res.status_code == 422 and "rejected" in res.json()["detail"]
    assert not FakeLiveKit.dispatched


def test_a_visitor_can_bring_the_speech_keys_too(site):
    client = site(open_access=False)
    own = {**SETUP, "speech": {"deepgram": "dg-mine-123"}}
    data = client.post("/api/session", json={"engine": "cascade", "setup": own}).json()
    metadata = claims(data["token"])["roomConfig"]["agents"][0]["metadata"]
    assert "dg-mine" not in metadata
    job = unpack(metadata, KEY, data["room"])
    assert job and job.speech and job.speech.deepgram == "dg-mine-123" and job.speech.cartesia is None
    wrong = {**SETUP, "speech": {"cartesia": "wrong-key"}}
    assert client.post("/api/check", json=wrong).status_code == 422


def test_own_speech_keys_replace_the_sites_credit(monkeypatch):
    monkeypatch.setenv("LIVEKIT_API_KEY", "key")  # LiveKit Inference wants a key pair, and CI has none
    monkeypatch.setenv("LIVEKIT_API_SECRET", "secret")
    cfg = Settings(_env_file=None, livekit_api_key="key", livekit_api_secret=SecretStr("secret"))
    speech = Speech(deepgram="dg-mine-123", cartesia="sk-car-123")
    own = session_options(cfg, None, "cascade", speech=speech)
    assert (type(own["stt"]).__module__, type(own["tts"]).__module__) == (
        "livekit.plugins.deepgram.stt",
        "livekit.plugins.cartesia.tts",
    )
    for provider, hears, speaks in (("gemini", "deepgram", "fishaudio"), ("deepseek", "inworld", "inworld")):
        model = Model(provider=provider, name="any", api_key="llm-mine-123")
        keys = Speech(deepgram="dg-mine-123", fishaudio="fish-mine-123", inworld="aW53b3JsZA==")
        stack = session_options(cfg, None, "cascade", model, keys)
        assert f".{hears}." in type(stack["stt"]).__module__ and f".{speaks}." in type(stack["tts"]).__module__
        credit = session_options(cfg, None, "cascade", model)
        assert credit["stt"].model.startswith(hears) and credit["tts"].model.startswith(speaks)
    shared = session_options(cfg, None, "cascade")
    assert "inference" in type(shared["stt"]).__module__ and "inference" in type(shared["tts"]).__module__


def test_one_model_needs_a_gemini_key(site):
    client = site()
    assert client.post("/api/session", json={"engine": "realtime", "setup": SETUP}).status_code == 422
    gemini = {**SETUP, "model": {"provider": "gemini", "name": "gemini-3.8-flash", "api_key": "AIza-mine"}}
    assert client.post("/api/session", json={"engine": "realtime", "setup": gemini}).status_code == 200


def test_all_visitors_together_have_a_daily_limit(site):
    client = site(sessions_per_day=1)
    assert [client.post("/api/session").status_code for _ in range(2)] == [200, 429]


def test_own_details_are_off_without_a_seal_key(site):
    client = site(seal_key=None, open_access=False)
    assert client.get("/api/options").json()["ownSetup"] is False
    assert client.post("/api/session", json={"setup": SETUP}).status_code == 503
    assert (
        client.post("/api/call", json={"number": NUMBER, "consent": True, "setup": SETUP, "line": LINE}).status_code
        == 422
    )
    assert not FakeLiveKit.dispatched


def test_only_so_many_calls_at_once(site):
    client = site(calls_at_once=2)
    FakeLiveKit.rooms = ["call-a", "call-b", "visit-c"]
    res = client.post("/api/call", json={"number": NUMBER, "consent": True})
    assert res.status_code == 429 and "busy" in res.json()["detail"]


def test_a_visitor_too_many_hears_it_at_once(site):
    client = site()
    FakeLiveKit.rooms = ["visit-a", "visit-b", "visit-c", "visit-d", "call-e", "warm-f"]
    session = client.post("/api/session", json={"engine": "cascade"})
    assert session.status_code == 429 and "busy" in session.json()["detail"]
    FakeLiveKit.rooms = FakeLiveKit.rooms[1:]
    assert client.post("/api/session", json={"engine": "cascade"}).status_code == 200


def test_the_page_learns_which_part_has_stopped():
    def error(kind, *, recoverable=False):
        return kind(timestamp=0, label="x", error=Exception(), recoverable=recoverable)

    assert broken(error(stt.STTError)) == Status.NO_SPEECH
    assert broken(error(tts.TTSError)) == Status.NO_SPEECH
    assert broken(error(llm.LLMError)) == Status.NO_MODEL
    assert broken(error(llm.RealtimeModelError)) == Status.NO_MODEL
    assert broken(error(stt.STTError, recoverable=True)) is None


def test_no_call_without_working_limits(site, monkeypatch):
    class Down(MemoryStore):
        async def blocked(self, number_key: str) -> bool:
            raise ConnectionError

    client = site()
    monkeypatch.setattr(server, "store", Down)
    assert client.post("/api/call", json={"number": NUMBER, "consent": True}).status_code == 503
    assert not FakeLiveKit.dispatched


def test_sealed_details_open_only_with_the_key_in_the_right_room_and_in_time(monkeypatch):
    job = Job(channel="phone", room="call-1", number=NUMBER, line=Line(**LINE))
    sealed = pack(job, KEY)
    assert unpack(sealed, KEY, "call-1") == job
    assert unpack(sealed, KEY, "call-2") is None
    assert unpack(sealed, SecretStr("another key"), "call-1") is None
    assert unpack(sealed[:-6] + "AAAA==", KEY, "call-1") is None
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now + jobs.SEAL_SECONDS + 5)
    assert unpack(sealed, KEY, "call-1") is None


def test_open_metadata_can_choose_an_engine_and_nothing_else():
    forged = json.dumps({"engine": "cascade", "channel": "phone", "number": NUMBER})
    assert unpack(forged, KEY, "r") == Job(engine="cascade")
    assert unpack("", None, "r") == Job()
    assert unpack('{"engine": "unknown"}', KEY, "r") is None


def test_private_details_never_print():
    job = Job(prompt="secret plan", model=Model(**SETUP["model"]))
    assert "secret plan" not in repr(job) and "sk-mine" not in repr(job)
    assert "hunter2" not in repr(Line(**LINE)) and NUMBER not in repr(Job(number=NUMBER))


def test_latency_events_are_milliseconds():
    eou = metrics.EOUMetrics(
        timestamp=0, end_of_utterance_delay=0.412, transcription_delay=0.1, on_user_turn_completed_delay=0.0
    )
    assert latency_event(eou) == {"kind": "end_of_turn", "ms": 412}


def test_the_example_persona_is_complete_and_names_nobody():
    persona = host_persona()
    assert persona.projects and all(p.facts and p.summary for p in persona.projects)
    assert not persona.email and not persona.visitors


@pytest.mark.parametrize(
    "status, body, rejected",
    [
        (401, {}, True),
        (400, {}, True),
        (200, {"data": [{"id": "models/another"}]}, True),
        (200, {"data": [{"id": "models/gemini-3.8-flash"}]}, False),
        (500, {}, False),  # the provider's problem, not the key's
        (200, {"unexpected": 1}, False),
    ],
)
async def test_a_key_is_checked_with_its_provider(monkeypatch, status, body, rejected):
    async def handle(_: web.Request) -> web.Response:
        return web.json_response(body, status=status)

    app = web.Application()
    app.router.add_get("/models", handle)
    async with TestServer(app) as provider:
        fake = PROVIDERS["gemini"].model_copy(update={"url": str(provider.make_url("")).rstrip("/")})
        monkeypatch.setitem(PROVIDERS, "gemini", fake)
        model = Model(provider="gemini", name="gemini-3.8-flash", api_key="AIza-mine")
        if rejected:
            with pytest.raises(Rejected):
                await providers.check(model)
        else:
            await providers.check(model)


async def test_no_call_is_started_for_a_visitor_who_has_left():
    page = SimpleNamespace(kind=rtc.ParticipantKind.PARTICIPANT_KIND_STANDARD)
    agent = SimpleNamespace(kind=rtc.ParticipantKind.PARTICIPANT_KIND_AGENT)
    assert await visitor_waits(SimpleNamespace(remote_participants={"visitor-1": page}))
    assert not await visitor_waits(SimpleNamespace(remote_participants={"agent-2": agent}), seconds=0.2)


def test_a_long_persona_is_joined_from_its_parts(tmp_path):
    path = tmp_path / "persona.toml"
    whole = "name = 'Zoë'".encode()
    (tmp_path / "persona.toml.1of2").write_bytes(whole[:11])  # in the middle of a letter
    with pytest.raises(FileNotFoundError):
        read(path)
    (tmp_path / "persona.toml.2of2").write_bytes(whole[11:])
    assert read(path) == "name = 'Zoë'"


@pytest.mark.skipif(not server.WEB.exists(), reason="needs the built site")
@pytest.mark.parametrize(
    ("path", "status"),
    [("/", 200), ("/setup", 200), ("/history", 200), ("/how", 200), ("/build", 200), ("/nothing-here", 404)],
)
def test_an_unknown_address_is_a_404(path, status):
    assert TestClient(server.app).get(path).status_code == status

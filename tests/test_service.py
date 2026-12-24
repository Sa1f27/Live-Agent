"""Fast tests that need no model and no network: the web service, the sealed job details and the latency events."""

import base64
import json
import time
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from livekit.agents import metrics
from pydantic import SecretStr

from live_agent import job as jobs
from live_agent import server
from live_agent.assistant import ProjectSlug
from live_agent.config import Settings
from live_agent.job import Job, Line, pack, unpack
from live_agent.knowledge import PROJECTS
from live_agent.store import MemoryStore
from live_agent.worker import latency_event

KEY = SecretStr("a-test-key")
NUMBER = "+4915123456789"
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
    """The web service with chosen settings, an empty store and no LiveKit."""

    def make(**overrides) -> TestClient:
        defaults = {"seal_key": KEY, "sip_trunk_id": "ST_test", "redis_url": SecretStr("redis://unused")}
        cfg, fresh = Settings(_env_file=None, **{**defaults, **overrides}), MemoryStore()
        monkeypatch.setattr(server, "settings", lambda: cfg)
        monkeypatch.setattr(server, "store", lambda: fresh)
        monkeypatch.setattr(server.api, "LiveKitAPI", FakeLiveKit)
        FakeLiveKit.rooms, FakeLiveKit.dispatched = [], []
        return TestClient(server.app)

    return make


def test_a_browser_token_joins_one_fresh_room_and_brings_the_agent(site):
    data = site().post("/api/session", json={"engine": "cascade"}).json()
    c = claims(data["token"])
    assert c["video"]["room"] == data["room"] and c["video"]["roomJoin"] is True
    assert "roomAdmin" not in c["video"] and "roomCreate" not in c["video"]
    assert c["roomConfig"]["agents"] == [{"agentName": "huzaifah", "metadata": '{"engine": "cascade"}'}]
    assert c["exp"] - c["nbf"] <= 600


def test_the_portfolio_can_still_start_a_session_without_a_body(site):
    c = claims(site().post("/api/session").json()["token"])
    assert c["roomConfig"]["agents"] == [{"agentName": "huzaifah"}]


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


def test_a_visitor_can_bring_a_line_where_the_site_has_none(site):
    client = site(sip_trunk_id=None, redis_url=None)
    options = client.get("/api/options").json()
    assert options["sharedLine"] is False and options["ownLine"] is True
    assert client.post("/api/call", json={"number": NUMBER, "consent": True}).status_code == 503
    res = client.post("/api/call", json={"number": NUMBER, "consent": True, "line": LINE})
    (request,) = FakeLiveKit.dispatched
    assert "hunter2" not in request.metadata and "twilio" not in request.metadata
    job = unpack(request.metadata, KEY, res.json()["room"])
    assert job and job.line and job.line.password == "hunter2"


def test_phone_calls_are_off_without_a_seal_key(site):
    client = site(seal_key=None)
    options = client.get("/api/options").json()
    assert options["sharedLine"] is False and options["ownLine"] is False
    assert client.post("/api/call", json={"number": NUMBER, "consent": True, "line": LINE}).status_code == 503


def test_only_so_many_calls_at_once(site):
    client = site(calls_at_once=2)
    FakeLiveKit.rooms = ["call-a", "call-b", "visit-c"]
    res = client.post("/api/call", json={"number": NUMBER, "consent": True})
    assert res.status_code == 429 and "busy" in res.json()["detail"]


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
    assert "hunter2" not in repr(Line(**LINE)) and NUMBER not in repr(Job(number=NUMBER))


def test_latency_events_are_milliseconds():
    eou = metrics.EOUMetrics(
        timestamp=0, end_of_utterance_delay=0.412, transcription_delay=0.1, on_user_turn_completed_delay=0.0
    )
    assert latency_event(eou) == {"kind": "end_of_turn", "ms": 412}


def test_every_project_is_reachable_by_the_tool():
    assert set(ProjectSlug.__args__) == set(PROJECTS)
    for p in PROJECTS.values():
        assert p.image.startswith("https://") and p.facts and p.summary

"""Fast tests that need no model: tokens, the rate limit, the latency events and the knowledge."""

import base64
import json

from fastapi.testclient import TestClient
from livekit.agents import metrics

from live_agent import server
from live_agent.assistant import ProjectSlug
from live_agent.knowledge import PROJECTS
from live_agent.worker import latency_event


def claims(token: str) -> dict:
    body = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))


def test_token_joins_one_fresh_room_and_dispatches_the_agent():
    server._recent.clear()
    data = TestClient(server.app).post("/api/session").json()
    c = claims(data["token"])
    assert c["video"]["room"] == data["room"] and c["video"]["roomJoin"] is True
    assert "roomAdmin" not in c["video"] and "roomCreate" not in c["video"]
    assert c["roomConfig"]["agents"] == [{"agentName": "huzaifah"}]
    assert c["exp"] - c["nbf"] <= 600


def test_rate_limit_is_per_visitor_and_slides():
    server._recent.clear()
    limit = server.settings().sessions_per_hour
    assert all(server.allow("1.1.1.1", now=1000 + i) for i in range(limit))
    assert not server.allow("1.1.1.1", now=1100)
    assert server.allow("2.2.2.2", now=1100)
    assert server.allow("1.1.1.1", now=1000 + 3601)


def test_latency_events_are_milliseconds():
    eou = metrics.EOUMetrics(
        timestamp=0, end_of_utterance_delay=0.412, transcription_delay=0.1, on_user_turn_completed_delay=0.0
    )
    assert latency_event(eou) == {"kind": "end_of_turn", "ms": 412}


def test_every_project_is_reachable_by_the_tool():
    assert set(ProjectSlug.__args__) == set(PROJECTS)
    for p in PROJECTS.values():
        assert p.image.startswith("https://") and p.facts and p.summary

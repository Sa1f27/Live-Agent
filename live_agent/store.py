"""What the web service and the agent worker share: counters for the limits and the do-not-call list.

Redis in production, because the two run as separate processes and a serverless host runs many copies of the first.
The in-memory store is for one instance on one machine and for the tests; the shared phone line needs Redis.
"""

import time
from functools import lru_cache
from typing import Protocol

from redis.asyncio import Redis

from .config import settings


class Store(Protocol):
    async def hit(self, key: str, limit: int, window: int) -> bool:
        """Counts one use of `key`. False once `limit` is passed within `window` seconds."""

    async def block(self, number_key: str) -> None: ...

    async def blocked(self, number_key: str) -> bool: ...


class RedisStore:
    """Opens a connection per use. There are only a few per call, and a serverless host may run every request in an
    event loop of its own, where a connection kept from an earlier one is dead."""

    def __init__(self, url: str) -> None:
        self.url = url

    def connect(self) -> Redis:
        return Redis.from_url(self.url, decode_responses=True, socket_timeout=5, socket_connect_timeout=5)

    async def hit(self, key: str, limit: int, window: int) -> bool:
        slot = f"live-agent:hits:{key}:{int(time.time() // window)}"
        async with self.connect() as redis, redis.pipeline(transaction=True) as pipe:
            count, _ = await pipe.incr(slot).expire(slot, window).execute()
        return count <= limit

    async def block(self, number_key: str) -> None:
        async with self.connect() as redis:
            await redis.sadd("live-agent:do-not-call", number_key)

    async def blocked(self, number_key: str) -> bool:
        async with self.connect() as redis:
            return bool(await redis.sismember("live-agent:do-not-call", number_key))


class MemoryStore:
    def __init__(self) -> None:
        self.hits: dict[str, tuple[int, int]] = {}
        self.do_not_call: set[str] = set()

    async def hit(self, key: str, limit: int, window: int) -> bool:
        slot = int(time.time() // window)
        last, count = self.hits.get(key, (slot, 0))
        count = count + 1 if last == slot else 1
        self.hits[key] = (slot, count)
        return count <= limit

    async def block(self, number_key: str) -> None:
        self.do_not_call.add(number_key)

    async def blocked(self, number_key: str) -> bool:
        return number_key in self.do_not_call


@lru_cache
def store() -> Store:
    url = settings().redis_url
    if url is None:
        return MemoryStore()
    return RedisStore(url.get_secret_value())

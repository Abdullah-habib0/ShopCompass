"""Conversations must not hold a database connection for the length of a turn (PostgreSQL integration)."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from os import environ
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app.config import Settings
from app.main import create_app
from app.repositories.conversations import Conversations, Identity, ThreadBusy, ThreadUnavailable
from app.repositories.database import make_pool, setup_checkpoints

BRIDGE = "local-test-key-" * 3
TURN_SECONDS = 6  # longer than the connection pool's 5 s wait
CONCURRENT_CHATS = 6  # more than either connection pool holds


class SlowModel:
    def bind_tools(self, _tools):
        return self

    async def ainvoke(self, _messages):
        await asyncio.sleep(TURN_SECONDS)
        return AIMessage(content="Here you go.")


def unreachable_store(_request: httpx.Request) -> httpx.Response:
    raise AssertionError("Guest chats do not call Supabase.")


needs_database = pytest.mark.skipif(
    "ASSISTANT_TEST_DATABASE_URL" not in environ, reason="Needs an isolated migrated Postgres DB",
)


def with_conversations(test):
    async def run():
        async with make_pool(environ["ASSISTANT_TEST_DATABASE_URL"]) as pool:
            await test(Conversations(pool), pool)

    asyncio.run(run(), loop_factory=asyncio.SelectorEventLoop)


@needs_database
def test_a_conversation_serves_one_request_at_a_time_and_only_its_owner():
    async def test(conversations, _pool):
        owner, stranger = Identity("guest", uuid4()), Identity("guest", uuid4())
        thread = uuid4()
        async with conversations.claim(thread, owner, create=True):
            with pytest.raises(ThreadBusy):
                async with conversations.claim(thread, owner):
                    pass
            with pytest.raises(ThreadUnavailable):
                async with conversations.claim(thread, stranger):
                    pass
        async with conversations.claim(thread, owner):
            pass

    with_conversations(test)


@needs_database
def test_an_expired_lease_is_free_and_a_late_release_keeps_the_new_lease():
    async def test(conversations, pool):
        owner = Identity("customer", uuid4())
        thread = uuid4()
        stuck = conversations.claim(thread, owner, create=True)
        await stuck.__aenter__()  # a request whose process then stopped
        async with pool.connection() as conn:
            await conn.execute("update conversations set lease_expires_at = now() - interval '1 second' where id=%s",
                               (thread,))
        async with conversations.claim(thread, owner):
            await stuck.__aexit__(None, None, None)  # the old request's release arrives late
            with pytest.raises(ThreadBusy):
                async with conversations.claim(thread, owner):
                    pass

    with_conversations(test)


@needs_database
def test_slow_turns_in_separate_conversations_all_complete():
    url = environ["ASSISTANT_TEST_DATABASE_URL"]
    asyncio.run(setup_checkpoints(url), loop_factory=asyncio.SelectorEventLoop)
    config = Settings(
        database_url=url, bridge_key=BRIDGE, groq_key="fixture",
        supabase_url="https://store.example", supabase_key="fixture",
    )
    app = create_app(config, model=SlowModel(), http_transport=httpx.MockTransport(unreachable_store))
    with TestClient(app, headers={"X-ShopCompass-Bridge": BRIDGE},
                    backend_options={"loop_factory": asyncio.SelectorEventLoop}) as client:
        def chat(_):
            guest = {"X-ShopCompass-Guest": str(uuid4()), "X-ShopCompass-Network": uuid4().hex * 2}
            return client.post("/api/v1/chat", headers=guest, json={"message": "Hello"})

        with ThreadPoolExecutor(CONCURRENT_CHATS) as executor:
            responses = list(executor.map(chat, range(CONCURRENT_CHATS)))
    assert [response.status_code for response in responses] == [200] * CONCURRENT_CHATS
    assert all(response.json()["reply"] == "Here you go." for response in responses)

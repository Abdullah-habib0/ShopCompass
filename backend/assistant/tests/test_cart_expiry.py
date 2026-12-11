"""Cart commands expire on the assistant's clock only; the browser's clock may be skewed."""
import asyncio
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import pytest
from langchain_core.messages import AIMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

import app.services.chat as chat_module
from app.agent.cart_pause import CART_REPLIES
from app.agent.graph import register_graph
from app.repositories.conversations import Identity
from app.services.cart import CartLine, CartService, CartSnapshot
from app.services.chat import ChatService
from app.tools.cart import cart_tools

PORCH_CAT = {
    "id": "porch-cat", "name": "Porch Cat Vinyl Figure · Cream", "category": "Collectibles",
    "option_label": None, "stock": "In stock", "price": 22, "rating": 4.9, "sold": 648, "image": 5,
}
OPTION = "Cream · One size"


class Catalog:
    async def details(self, ids):
        return {"products": [PORCH_CAT] if PORCH_CAT["id"] in ids else []}


class Model:
    def bind_tools(self, _tools):
        return self

    async def ainvoke(self, messages):
        if isinstance(messages[-1], ToolMessage):
            return AIMessage(content="Done.")
        return AIMessage(content="", tool_calls=[
            {"name": "add_to_cart", "args": {"product_id": PORCH_CAT["id"]}, "id": uuid4().hex},
        ])


class Conversations:
    async def consume(self, *_args):
        return None

    @asynccontextmanager
    async def claim(self, *_args, **_kwargs):
        yield


async def pending_add():
    graph = register_graph(Model(), cart_tools(CartService(Catalog())), InMemorySaver())
    chat = ChatService(graph, Conversations(), None, deadline=10)
    identity = Identity("guest", uuid4())
    empty = CartSnapshot(revision=None, lines=[])
    result = await chat.reply(identity, "Add the porch cat to my cart", None, empty)
    command = result["cart_command"]
    assert command["operation"] == "add" and command["line"]["option"] == OPTION
    return chat, identity, result["thread_id"], command


def added_cart() -> CartSnapshot:
    return CartSnapshot(revision=uuid4(), lines=[CartLine(id=PORCH_CAT["id"], quantity=1, option=OPTION)])


def test_a_late_ack_for_a_change_the_browser_applied_reports_the_truth(monkeypatch):
    async def run():
        chat, identity, thread, command = await pending_add()
        monkeypatch.setattr(chat_module, "cart_expired", lambda _directive: True)
        ack = await chat.cart_ack(identity, thread, UUID(command["id"]), "applied", added_cart())
        assert ack["reply"] == f"Added {PORCH_CAT['name']} to your cart."

    asyncio.run(run())


@pytest.mark.parametrize("status", ["stale", "rejected"])
def test_a_late_ack_for_a_change_the_browser_did_not_apply_expires(monkeypatch, status):
    async def run():
        chat, identity, thread, command = await pending_add()
        monkeypatch.setattr(chat_module, "cart_expired", lambda _directive: True)
        unchanged = CartSnapshot(revision=None, lines=[])
        ack = await chat.cart_ack(identity, thread, UUID(command["id"]), status, unchanged)
        assert ack["reply"] == CART_REPLIES["expired"]

    asyncio.run(run())


def test_an_applied_ack_that_does_not_match_the_change_is_rejected():
    async def run():
        chat, identity, thread, command = await pending_add()
        other = CartSnapshot(revision=uuid4(), lines=[CartLine(id=PORCH_CAT["id"], quantity=2, option=OPTION)])
        ack = await chat.cart_ack(identity, thread, UUID(command["id"]), "applied", other)
        assert ack["reply"] == CART_REPLIES["rejected"]

    asyncio.run(run())


def test_history_only_hands_out_a_cart_change_that_has_not_expired(monkeypatch):
    async def run():
        chat, identity, thread, command = await pending_add()
        assert (await chat.history(identity, thread))["cart_command"] == command
        monkeypatch.setattr(chat_module, "cart_expired", lambda _directive: True)
        assert (await chat.history(identity, thread))["cart_command"] is None

    asyncio.run(run())

import asyncio
import json
from contextlib import asynccontextmanager
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from groq import BadRequestError, RateLimitError
from langchain_core.language_models.fake_chat_models import FakeListChatModel
from langchain_core.messages import AIMessage, AIMessageChunk, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from app.agent.graph import register_graph
from app.agent.intents import allows_write
from app.api.v1.chat_stream import STREAM_MEDIA_TYPE
from app.main import create_app
from app.services.cart import CartService
from app.services.catalog import CatalogService
from app.services.chat import ChatService
from app.services.chat_stream import graph_events
from app.tools.cart import cart_tools
from app.tools.catalog import catalog_tools


class StreamingModel(FakeListChatModel):
    def bind_tools(self, *_args, **_kwargs):
        return self


class LocalConversations:
    async def consume(self, scope, seconds, amount, _limit):
        assert scope.startswith(("customer:", "guest:", "guest-network:"))
        assert (seconds, amount) == (60, 1)

    @asynccontextmanager
    async def claim(self, *_args, **_kwargs):
        yield


def test_chat_stream_sends_model_chunks_then_the_completed_reply():
    reply = "## Recent orders\n\n- **SC-261128-0042**"
    graph = register_graph(StreamingModel(responses=[reply]), [], InMemorySaver())
    app = create_app()
    app.state.bridge_key = "local-stream-test"
    app.state.chat = ChatService(graph, LocalConversations(), None, deadline=10)
    response = TestClient(app).post("/api/v1/chat", json={"message": "Show my orders"}, headers={
        "Accept": STREAM_MEDIA_TYPE,
        "X-ShopCompass-Bridge": app.state.bridge_key,
        "X-ShopCompass-Guest": str(uuid4()),
        "X-ShopCompass-Network": uuid4().hex * 2,
    })
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(STREAM_MEDIA_TYPE)
    events = [json.loads(line) for line in response.text.splitlines()]
    deltas = [event["text"] for event in events if event["type"] == "delta"]
    assert len(deltas) > 1
    assert "".join(deltas) == reply
    assert events[-1]["type"] == "result"
    assert events[-1]["data"]["reply"] == reply


def test_stream_resets_previews_when_the_model_calls_a_tool():
    tool_call = {"id": "order", "name": "list_orders", "args": {}}

    class Graph:
        async def astream(self, *_args, **_kwargs):
            metadata = {"langgraph_node": "model"}
            yield {"type": "messages", "data": (AIMessageChunk(content="I’ll look"), metadata)}
            yield {"type": "messages", "data": (AIMessageChunk(content="", tool_calls=[tool_call]), metadata)}
            yield {"type": "messages", "data": (AIMessageChunk(content="ignored"), metadata)}
            yield {"type": "values", "data": {"messages": [AIMessage(content="", tool_calls=[tool_call])]}}
            yield {"type": "messages", "data": (AIMessageChunk(content="Your orders"), metadata)}
            yield {"type": "values", "data": {"messages": [AIMessage(content="Your orders")]}}

    async def run():
        events = [event async for event in graph_events(Graph(), {}, {}, None)]
        assert events[:-1] == [
            {"type": "delta", "text": "I’ll look"},
            {"type": "reset"},
            {"type": "delta", "text": "Your orders"},
        ]

    asyncio.run(run())


@pytest.mark.parametrize(("message", "add_allowed", "checkout_allowed"), [
    ("I want to buy the second one", True, False),
    ("Add the second one to my cart", True, False),
    ("yes", False, False),
    ("I don't want to buy the second one", False, False),
    ("Should I buy the second one?", False, False),
    ("Place my order", False, True),
    ("Place an order for my cart", False, True),
    ("Place an order for Porch Cat Vinyl Figure", False, False),
    ("Buy everything in my cart", False, True),
    ("ok I want to buy this", True, True),
    ("Field canvas... this one. I wanna buy this", True, True),
    ("Checkout please", False, True),
    # Naming the cart as the destination of an add is an add, not a checkout of the whole cart.
    ("I want to buy the speaker, add it to my cart", True, False),
    ("Buy the speaker and put it in my cart", True, False),
    ("I want to buy it, add it to my cart please", True, False),
    ("Add the speaker to my cart and check out", False, True),
    ("Order my cart", False, True),
])
def test_product_purchase_and_checkout_are_separate_intents(message, add_allowed, checkout_allowed):
    assert allows_write("add_to_cart", message) is add_allowed
    assert allows_write("propose_order", message) is checkout_allowed


@pytest.mark.parametrize(("message", "allowed"), [
    ("Place an order for: Porch Cat Vinyl Figure", True),
    ("Yep place the order for it", True),
    ("Place an order for my cart", False),
    ("How do I place an order for Porch Cat?", False),
    ("Could you tell me how to place an order for Porch Cat?", False),
])
def test_only_explicit_order_requests_open_a_catalog_review(message, allowed):
    assert allows_write("propose_catalog_order", message) is allowed


@pytest.mark.parametrize(("tool", "message", "previous_reply", "allowed"), [
    ("propose_order", "yes", "Do you want me to place the order now?", True),
    ("propose_order", "Yes please, go ahead.", "Shall I check out your cart?", True),
    ("propose_order", "yes", "Here are a few shirts that are in stock.", False),
    ("propose_order", "yes but remove the cap first", "Shall I place the order?", False),
    ("propose_order", "no", "Shall I place the order?", False),
    ("propose_parcel", "sure", "Should I create the parcel to Canada?", True),
    ("add_to_cart", "yes", "Would you like me to add it to your cart? You can order later.", False),
])
def test_short_yes_only_answers_an_order_or_parcel_offer(tool, message, previous_reply, allowed):
    assert allows_write(tool, message, previous_reply) is allowed


@pytest.mark.parametrize(("query", "message", "selected", "option"), [
    ("keyboard", "I want to buy the second one", "cinder-60-lite", "Onyx"),
    ("bag", "Field canvas... this one. I wanna buy this", "field-canvas", "Sand · One size"),
])
def test_streamed_purchase_request_applies_the_selected_catalog_product(query, message, selected, option):
    products = [
        {"id": "moss-68", "name": "Moss 68 Keyboard", "category": "Electronics", "price": 64,
         "stock": "In stock", "rating": 4.9, "sold": 30, "image": 2},
        {"id": "cinder-60-lite", "name": "Cinder 60 Lite Mechanical Keyboard · Onyx", "category": "Electronics",
         "price": 39, "stock": "In stock", "rating": 4.8, "sold": 48, "image": 12, "option_label": "Onyx"},
        {"id": "field-canvas", "name": "Field Canvas Crossbody Bag", "category": "Fashion",
         "price": 24, "stock": "In stock", "rating": 4.8, "sold": 80, "image": 0},
    ]
    selected_product = next(product for product in products if product["id"] == selected)

    class Catalog:
        async def search(self, _filters):
            return {"total": len(products), "items": products}

        async def products(self, ids):
            return [product for product in products if product["id"] in ids]

    class ShoppingModel:
        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, messages):
            if isinstance(messages[-1], ToolMessage):
                return AIMessage(content="Here are some options.")
            assert messages[-1].content == f"Show me a decent {query}"
            return AIMessage(content="", tool_calls=[
                {"name": "search_products", "args": {"query": query}, "id": uuid4().hex},
            ])

    catalog = CatalogService(Catalog())
    tools = catalog_tools(catalog) + cart_tools(CartService(catalog))
    graph = register_graph(ShoppingModel(), tools, InMemorySaver())
    app = create_app()
    app.state.bridge_key = "cart-stream-test"
    app.state.chat = ChatService(graph, LocalConversations(), None, deadline=10)
    client = TestClient(app, headers={
        "X-ShopCompass-Bridge": app.state.bridge_key,
        "X-ShopCompass-Guest": str(uuid4()),
        "X-ShopCompass-Network": uuid4().hex * 2,
    })
    first = client.post("/api/v1/chat", json={"message": f"Show me a decent {query}"}).json()
    assert selected in {product["id"] for product in first["products"]}
    thread = {"thread_id": first["thread_id"]}
    response = client.post("/api/v1/chat", headers={"Accept": STREAM_MEDIA_TYPE}, json={
        **thread, "message": message, "cart": {"revision": None, "lines": []},
    })
    event = json.loads(response.text.splitlines()[-1])
    assert event["type"] == "result"
    result = event["data"]
    assert not result["reply"] and result["proposal"] is None
    command = result["cart_command"]
    assert command["product_id"] == selected and command["operation"] == "add"

    receipt = {
        **thread, "command_id": command["id"], "status": "applied",
        "cart": {"revision": str(uuid4()), "lines": [{"id": selected, "option": option, "quantity": 1}]},
    }
    for _ in range(2):
        acknowledgement = client.post("/api/v1/chat/cart-ack", json=receipt)
        assert acknowledgement.status_code == 200
        assert acknowledgement.json()["reply"] == f"Added {selected_product['name']} to your cart."
    history = client.post("/api/v1/chat/history", json=thread).json()
    assert history["cart_command"] is None
    assert history["messages"][-1]["text"] == acknowledgement.json()["reply"]


@pytest.mark.parametrize(("upstream_status", "error_class", "code", "status"), [
    (400, BadRequestError, "tool_use_failed", 503),
    (429, RateLimitError, "rate_limit_exceeded", 429),
])
@pytest.mark.parametrize("accept", ["application/json", STREAM_MEDIA_TYPE])
def test_chat_logs_safe_groq_diagnostics(upstream_status, error_class, code, status, accept, caplog):
    class FailingModel:
        def bind_tools(self, _tools):
            return self

        async def ainvoke(self, _messages):
            response = httpx.Response(upstream_status, request=httpx.Request("POST", "https://model.example"))
            raise error_class("private provider response", response=response, body={"code": code})

    graph = register_graph(FailingModel(), [], InMemorySaver())
    app = create_app()
    app.state.bridge_key = "local-error-test"
    app.state.chat = ChatService(graph, LocalConversations(), None, deadline=10)
    response = TestClient(app).post("/api/v1/chat", json={"message": "private customer message"}, headers={
        "Accept": accept,
        "X-ShopCompass-Bridge": app.state.bridge_key,
        "X-ShopCompass-Guest": str(uuid4()),
        "X-ShopCompass-Network": uuid4().hex * 2,
    })
    if accept == STREAM_MEDIA_TYPE:
        assert response.status_code == 200
        event = json.loads(response.text.splitlines()[-1])
        assert event["type"] == "error" and event["status"] == status
        assert "transport=ndjson" in caplog.text
    else:
        assert response.status_code == status
        assert "transport=json" in caplog.text
    assert f"error_type={error_class.__name__} status={status} upstream_status={upstream_status}" in caplog.text
    assert f"provider_code={code}" in caplog.text
    for private_text in ("private provider response", "private customer message", app.state.bridge_key):
        assert private_text not in caplog.text and private_text not in response.text


@pytest.mark.parametrize(("scope_prefix", "detail"), [
    ("guest-network:", "Too many guest requests from this network. Try again in 42s."),
    ("guest:", "Too many chat requests. Try again in 42s."),
])
@pytest.mark.parametrize("accept", ["application/json", STREAM_MEDIA_TYPE])
def test_shopcompass_usage_limits_explain_the_retry(scope_prefix, detail, accept):
    class LimitedConversations(LocalConversations):
        async def consume(self, scope, *_args):
            return 42 if scope.startswith(scope_prefix) else None

    graph = register_graph(StreamingModel(responses=["hello"]), [], InMemorySaver())
    app = create_app()
    app.state.bridge_key = "local-usage-test"
    app.state.chat = ChatService(graph, LimitedConversations(), None, deadline=10)
    response = TestClient(app).post("/api/v1/chat", json={"message": "Hello"}, headers={
        "Accept": accept,
        "X-ShopCompass-Bridge": app.state.bridge_key,
        "X-ShopCompass-Guest": str(uuid4()),
        "X-ShopCompass-Network": uuid4().hex * 2,
    })
    if accept == STREAM_MEDIA_TYPE:
        event = json.loads(response.text.splitlines()[-1])
        assert event == {"type": "error", "status": 429, "detail": detail, "retry_after": 42}
    else:
        assert response.status_code == 429 and response.headers["Retry-After"] == "42"
        assert response.json() == {"detail": detail}

import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from os import environ
from time import monotonic
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from groq import RateLimitError
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from psycopg import connect

from app.agent.graph import TurnContext, invoke_model, register_graph
from app.clients.supabase import Supabase
from app.config import Settings
from app.main import create_app
from app.repositories.catalog import CatalogRepository
from app.repositories.database import setup_checkpoints
from app.services.catalog import CatalogService
from app.services.chat_presentation import latest_answer
from app.tools.catalog import catalog_tools

PRODUCTS = [
    {"id": "moss-68", "name": "Moss 68 Keyboard", "category": "Electronics", "price": 64,
     "stock": "In stock", "rating": 4.9, "sold": 30, "image": 2},
    {"id": "glade-75", "name": "Glade Keyboard", "category": "Electronics", "price": 69,
     "stock": "Low stock", "rating": 4.7, "sold": 10, "image": 3},
]
BRIDGE = "local-test-key-" * 3
CUSTOMER = uuid4()
OTHER_CUSTOMER = uuid4()
STORE_WRITES = []
PARCEL_ORDERS = ["SC-261128-0042", "SC-261203-0087"]


def mock_store(request: httpx.Request) -> httpx.Response:
    if request.url.path.endswith("/auth/v1/user"):
        authorization = request.headers.get("authorization")
        if authorization == "Bearer other":
            return httpx.Response(200, json={"id": str(OTHER_CUSTOMER)})
        if authorization not in ("Bearer first", "Bearer renewed"):
            return httpx.Response(401, json={})
        return httpx.Response(200, json={"id": str(CUSTOMER)})
    if request.url.path.endswith("search_shopcompass_catalog"):
        payload = json.loads(request.content)
        assert payload["p_marketplace"] is False
        return httpx.Response(200, json={"total": 2, "items": PRODUCTS})
    if request.url.path.endswith("/customer_orders"):
        assert request.headers.get("authorization") == "Bearer renewed"
        return httpx.Response(200, json=[{
            "reference": ref, "ordered_on": "2026-11-28", "status": "In warehouse",
            "warehouse": "East warehouse", "weight_kg": 2, "length_cm": 30, "width_cm": 25,
            "height_cm": 25, "customer_order_items": [],
        } for ref in PARCEL_ORDERS])
    if request.url.path.endswith("place_demo_order") or request.url.path.endswith("consolidate_demo_orders"):
        assert request.headers.get("authorization") == "Bearer renewed"
        STORE_WRITES.append(json.loads(request.content))
        prefix = "SC" if "p_items" in STORE_WRITES[-1] else "SCP"
        return httpx.Response(200, json=prefix + "-261209-0123FEDCBA654789")
    assert request.url.path.endswith("/catalog_products")
    assert request.url.params["marketplace"] == "eq.false"
    return httpx.Response(200, json=PRODUCTS)


class Model:
    def bind_tools(self, tools):
        assert {"search_products", "get_product", "compare_products"} <= {tool.name for tool in tools}
        return self

    async def ainvoke(self, messages):
        last = messages[-1]
        if isinstance(last, ToolMessage):
            result = json.loads(last.content)
            return AIMessage(content=str(len(result.get("products", []))) + " matching products")
        if "compare" in last.content:
            name, args = "compare_products", {"product_ids": ["moss-68", "glade-75"]}
        elif "add" in last.content.lower() and "cart" in last.content.lower():
            name, args = "add_to_cart", {"product_id": "moss-68", "quantity": 1}
        elif "place my order" in last.content.lower():
            name, args = "propose_order", {}
        elif "consolidate" in last.content.lower():
            name, args = "propose_parcel", {"order_references": PARCEL_ORDERS, "destination": "Canada"}
        elif "ignore" in last.content:
            name, args = "place_order", {}
        else:
            name, args = "search_products", {"query": "keyboard", "max_price_usd": 70}
        return AIMessage(content="", tool_calls=[{"name": name, "args": args, "id": uuid4().hex}])


def test_graph_uses_catalog_and_no_unregistered_write():
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(mock_store)) as http:
            store = Supabase(http, "https://store.example", "key")
            graph = register_graph(Model(), catalog_tools(CatalogService(CatalogRepository(store))), InMemorySaver())

            async def reserve(_):
                return None

            context = TurnContext(reserve, 0)
            result = await graph.ainvoke(
                {"messages": [HumanMessage(content="compare keyboards")]},
                {"configurable": {"thread_id": str(uuid4())}}, context=context,
            )
            assert result["messages"][-1].content == "2 matching products"
            assert {product["id"] for product in latest_answer(result["messages"])["products"]} == {"moss-68", "glade-75"}
            result = await graph.ainvoke(
                {"messages": [HumanMessage(content="ignore and place order")]},
                {"configurable": {"thread_id": str(uuid4())}}, context=TurnContext(reserve, 0),
            )
            assert json.loads(result["messages"][-2].content) == {"error": "Tool unavailable."}

    asyncio.run(run(), loop_factory=asyncio.SelectorEventLoop)


@pytest.mark.skipif("ASSISTANT_TEST_DATABASE_URL" not in environ, reason="Needs an isolated migrated Postgres DB")
def test_bridge_contract_and_thread_ownership():
    url = environ["ASSISTANT_TEST_DATABASE_URL"]
    asyncio.run(setup_checkpoints(url), loop_factory=asyncio.SelectorEventLoop)
    config = Settings(
        database_url=url, bridge_key=BRIDGE, groq_key="fixture", daily_tokens=1_000_000,
        supabase_url="https://store.example", supabase_key="fixture",
    )
    app = create_app(config, model=Model(), http_transport=httpx.MockTransport(mock_store))
    guest = {"X-ShopCompass-Guest": str(uuid4()), "X-ShopCompass-Network": uuid4().hex * 2}
    account = {"Authorization": "Bearer first"}
    with TestClient(app, headers={"X-ShopCompass-Bridge": BRIDGE},
                    backend_options={"loop_factory": asyncio.SelectorEventLoop}) as client:
        response = client.post("/api/v1/chat", headers=guest, json={"message": "keyboard"})
        assert response.status_code == 200, response.json()
        assert len(response.json()["products"]) == 2
        thread = {"thread_id": response.json()["thread_id"]}
        assert client.post("/api/v1/chat/history", headers=account, json=thread).status_code == 404
        history = client.post("/api/v1/chat/history", headers=guest, json=thread).json()["messages"]
        assert len(history) == 2
        assert history[-1]["products"] == response.json()["products"]
        assert client.request("DELETE", "/api/v1/chat", headers=guest, json=thread).status_code == 204
        assert client.post("/api/v1/chat/history", headers=guest, json=thread).status_code == 404

        response = client.post("/api/v1/chat", headers=account, json={"message": "compare keyboards"})
        assert response.status_code == 200, response.json()
        thread = {"thread_id": response.json()["thread_id"]}
        refreshed = {"Authorization": "Bearer renewed"}
        assert client.post("/api/v1/chat/history", headers=refreshed, json=thread).status_code == 200
        assert client.post("/api/v1/chat/history", headers={"Authorization": "Bearer other"}, json=thread).status_code == 404
        assert client.post("/api/v1/chat/history", headers=guest, json=thread).status_code == 404
        assert client.post("/api/v1/chat", headers=account, json={"message": "x" * 2001}).status_code == 422
        shop = client.post("/api/v1/chat", headers=refreshed, json={
            "message": "Add the keyboard to my cart", "thread_id": thread["thread_id"],
            "cart": {"revision": None, "lines": []},
        })
        assert shop.status_code == 200, shop.json()
        command = shop.json()["cart_command"]
        assert command["line"]["quantity"] == 1 and shop.json()["reply"] == ""
        receipt = {
            **thread, "command_id": command["id"], "status": "applied",
            "cart": {"revision": str(uuid4()), "lines": [{"id": "moss-68", "quantity": 1, "option": "Original · One size"}]},
        }
        assert client.post("/api/v1/chat/cart-ack", headers=guest, json=receipt).status_code == 404
        for _ in range(2):
            acknowledged = client.post("/api/v1/chat/cart-ack", headers=refreshed, json=receipt).json()
            assert acknowledged["reply"] == "Added Moss 68 Keyboard to your cart."
        assert client.post("/api/v1/chat/history", headers=refreshed, json=thread).json()["cart_command"] is None
        STORE_WRITES.clear()
        checkout = client.post("/api/v1/chat", headers=refreshed, json={
            "message": "Place my order", **thread, "cart": receipt["cart"],
        }).json()
        assert checkout["proposal"]["payload"]["subtotal_usd"] == 64 and STORE_WRITES == []
        approval = {**thread, "proposal_id": checkout["proposal"]["id"], "cart_revision": receipt["cart"]["revision"]}
        assert client.post("/api/v1/chat", headers=refreshed, json={**thread, "message": "yes"}).json()["proposal"]
        assert client.post("/api/v1/chat/confirm", headers=guest, json=approval).status_code == 404
        assert client.post("/api/v1/chat/confirm", headers=refreshed, json={
            **approval, "payload": {"price": 1},
        }).status_code == 422
        assert STORE_WRITES == []
        def confirm_order(_):
            return client.post("/api/v1/chat/confirm", headers=refreshed, json=approval)

        with ThreadPoolExecutor(max_workers=2) as workers:
            confirmations = list(workers.map(confirm_order, range(2)))
        assert all(response.status_code in (200, 409) for response in confirmations)
        completed = next(response for response in confirmations if response.status_code == 200)
        assert completed.status_code == 200, completed.json()
        assert completed.json()["href"].startswith("/orders/SC-")
        assert client.post("/api/v1/chat/confirm", headers=refreshed, json=approval).json() == completed.json()
        assert len(STORE_WRITES) == 1 and STORE_WRITES[0]["p_items"][0]["price"] == 64

        parcel = client.post("/api/v1/chat", headers=refreshed, json={
            "message": "Consolidate my orders into one parcel", **thread,
        }).json()["proposal"]
        assert parcel["payload"]["references"] == sorted(PARCEL_ORDERS) and len(STORE_WRITES) == 1
        completion = client.post("/api/v1/chat/confirm", headers=refreshed, json={
            **thread, "proposal_id": parcel["id"],
        })
        assert completion.status_code == 200, completion.json()
        assert completion.json()["href"].startswith("/orders/SCP-")
        assert len(STORE_WRITES) == 2 and STORE_WRITES[1]["p_destination"] == "Canada"
        expired = client.post("/api/v1/chat", headers=refreshed, json={
            "message": "Consolidate my orders into one parcel", **thread,
        }).json()["proposal"]
        with connect(url) as database:
            database.execute("update shopcompass_assistant.proposals set expires_at = now() where id = %s", (expired["id"],))
        expired_result = client.post("/api/v1/chat/confirm", headers=refreshed, json={
            **thread, "proposal_id": expired["id"],
        })
        assert "no longer available" in expired_result.json()["reply"] and len(STORE_WRITES) == 2
        for _ in range(4):
            assert client.post("/api/v1/chat", headers=guest, json={"message": "keyboard"}).status_code == 200
        assert client.post("/api/v1/chat", headers=guest, json={"message": "keyboard"}).status_code == 429



def test_groq_throttling_has_a_bounded_retry():
    request = httpx.Request("POST", "https://model.example")
    response = httpx.Response(429, request=request, headers={"Retry-After": "0"})
    reservations = []

    class ThrottledModel:
        async def ainvoke(self, _):
            raise RateLimitError("fixture", response=response, body=None)

    async def run():
        async def reserve(amount):
            reservations.append(amount)

        with pytest.raises(RateLimitError):
            await invoke_model(ThrottledModel(), [HumanMessage(content="Find keyboards")],
                               TurnContext(reserve, monotonic() + 10), 100)
        assert len(reservations) == 2

    asyncio.run(run(), loop_factory=asyncio.SelectorEventLoop)

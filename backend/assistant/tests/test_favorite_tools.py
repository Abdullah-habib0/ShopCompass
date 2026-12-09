import asyncio
import json

import httpx
from test_catalog_chat import PRODUCTS

from app.agent.graph import TurnContext, run_tool
from app.clients.supabase import Supabase
from app.repositories.catalog import CatalogRepository
from app.repositories.favorites import FavoritesRepository
from app.services.catalog import CatalogService
from app.services.favorites import FavoritesService
from app.tools.favorites import favorite_tools


def test_favorite_write_requires_customer_intent_and_customer_token():
    calls = []

    def store_mock(request: httpx.Request):
        if request.url.path.endswith("catalog_products"):
            return httpx.Response(200, json=PRODUCTS)
        assert request.headers["Authorization"] == "Bearer customer-session"
        calls.append(request.method)
        if request.method == "POST":
            assert json.loads(request.content) == {"product_id": "moss-68"}
            assert "ignore-duplicates" in request.headers["Prefer"]
        else:
            assert request.url.params["product_id"] == "eq.moss-68"
        return httpx.Response(204)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(store_mock)) as http:
            store = Supabase(http, "https://shop.example", "public-key")
            tools = favorite_tools(FavoritesService(FavoritesRepository(store), CatalogService(CatalogRepository(store))))
            registry = {tool.name: tool for tool in tools}

            async def reserve(_):
                return None

            call = {"name": "save_favorite", "args": {"product_id": "moss-68", "customer_token": "forged"}}
            guest = TurnContext(reserve, 0)
            blocked = TurnContext(reserve, 0, "customer-session")
            assert "clear request" in json.loads(await run_tool(call, registry, blocked, "Compare keyboards"))["error"]
            assert "Sign in" in json.loads(await run_tool(call, registry, guest, "Save it to favorites"))["error"]
            assert calls == []
            assert json.loads(await run_tool(call, registry, blocked, "Save it to favorites"))["saved"] is True
            removal = {**call, "name": "remove_favorite"}
            assert json.loads(await run_tool(removal, registry, blocked, "Remove it from favorites"))["saved"] is False
            assert calls == ["POST", "DELETE"]

    asyncio.run(run(), loop_factory=asyncio.SelectorEventLoop)

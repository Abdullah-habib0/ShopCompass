import asyncio
import json
from uuid import uuid4

import httpx
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from app.agent.graph import TurnContext, register_graph
from app.clients.supabase import Supabase
from app.repositories.orders import OrdersRepository
from app.services.orders import OrdersService
from app.tools.orders import order_tools

REFERENCE = "SC-261128-0042"
ORDER = {
    "reference": REFERENCE, "ordered_on": "2026-11-28", "status": "In warehouse",
    "warehouse": "East warehouse", "weight_kg": 2, "length_cm": 30, "width_cm": 25, "height_cm": 25,
    "customer_order_items": [{"product_id": "moss-68", "quantity": 1}],
}


class QuoteModel:
    def bind_tools(self, tools):
        for tool in tools:
            assert "customer_token" not in tool.tool_call_schema.model_json_schema().get("properties", {})
        return self

    async def ainvoke(self, messages):
        if isinstance(messages[-1], ToolMessage):
            return AIMessage(content=messages[-1].content)
        return AIMessage(content="", tool_calls=[{
            "name": "estimate_shipping", "id": uuid4().hex,
            "args": {"order_references": [REFERENCE], "destination": "Canada", "customer_token": "forged"},
        }])


def test_private_calls_use_runtime_identity_and_storefront_quote():
    seen = []

    def auth_store(request):
        seen.append(request.headers.get("authorization"))
        assert request.url.params["reference"] == f"in.({REFERENCE})"
        return httpx.Response(200, json=[ORDER])

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(auth_store)) as http:
            service = OrdersService(OrdersRepository(Supabase(http, "https://store.example", "key")))
            graph = register_graph(QuoteModel(), order_tools(service), InMemorySaver())

            async def reserve(_):
                return None

            for token in (None, "valid-session"):
                state = await graph.ainvoke(
                    {"messages": [HumanMessage(content="estimate shipping")]},
                    {"configurable": {"thread_id": str(uuid4())}}, context=TurnContext(reserve, 0, token),
                )
                result = json.loads(state["messages"][-1].content)
                if token:
                    assert result["billable_weight_kg"] == 4
                    assert [line["price"] for line in result["options"]] == [38, 56, 80]
                else:
                    assert result["href"] == "/sign-in"
            assert seen == ["Bearer valid-session"]
            result = await service.estimate("valid-session", [REFERENCE, REFERENCE], "Canada")
            assert "once" in result["error"]

    asyncio.run(run(), loop_factory=asyncio.SelectorEventLoop)

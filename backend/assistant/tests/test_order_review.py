import asyncio
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import httpx
import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from app.agent.graph import register_graph
from app.clients.supabase import Supabase
from app.repositories.conversations import Identity, ThreadUnavailable
from app.repositories.fulfillment import FulfillmentRepository
from app.services.cart import CartLine, CartService, CartSnapshot
from app.services.chat import ChatService
from app.services.confirmation import ConfirmationService
from app.services.fulfillment import FulfillmentService
from app.services.order_review import OrderReview
from app.tools.cart import cart_tools
from app.tools.catalog import catalog_tools
from app.tools.fulfillment import fulfillment_tools

PORCH_CAT = {
    "id": "porch-cat", "name": "Porch Cat Vinyl Figure · Cream", "category": "Collectibles",
    "option_label": None, "stock": "Low stock", "price": 22, "rating": 4.9, "sold": 648, "image": 5,
}
SUNSET_COUPE = {
    "id": "sunset-coupe-diecast", "name": "Sunset Coupe Die-Cast Model · 1:64",
    "category": "Collectibles", "option_label": None, "stock": "In stock", "price": 18,
}


class Catalog:
    async def details(self, ids):
        products = [PORCH_CAT, SUNSET_COUPE, {
            "id": "pavement-skate-low", "name": "Pavement Skate Low · Black and White",
            "category": "Sneakers", "option_label": None, "stock": "In stock", "price": 49,
        }]
        return {"products": [product for product in products if product["id"] in ids]}

    async def search(self, query, *_args):
        return {"products": [PORCH_CAT] if query.lower() in PORCH_CAT["name"].lower() else []}


class Model:
    def bind_tools(self, _tools):
        return self

    async def ainvoke(self, messages):
        if messages[-1].content == "Can I ship to Canada?":
            return AIMessage(content="Yes, ShopCompass ships to Canada.")
        assert messages[-1].content == "Place my order"
        return AIMessage(content="", tool_calls=[{"name": "propose_order", "args": {}, "id": "checkout"}])


class Conversations:
    def __init__(self):
        self.owners = {}

    async def consume(self, *_args):
        return None

    @asynccontextmanager
    async def claim(self, thread, identity, *, create=False):
        owner = (identity.kind, identity.identifier)
        if create:
            self.owners[thread] = owner
        if self.owners.get(thread) != owner:
            raise ThreadUnavailable()
        yield


class Proposals:
    def __init__(self):
        self.records = {}

    async def record(self, thread, customer, proposal):
        self.records.setdefault((thread, customer, UUID(proposal["id"])), {
            **proposal, "state": "pending", "result": None,
        })

    async def get(self, thread, customer, proposal):
        return self.records.get((thread, customer, proposal))

    async def claim(self, thread, customer, proposal):
        record = self.records[(thread, customer, proposal)]
        assert record["state"] == "pending"
        record["state"] = "executing"
        return True

    async def finish(self, thread, customer, proposal, result):
        self.records[(thread, customer, proposal)].update(state="finished", result=result)


class Orders:
    def __init__(self):
        self.placed = []

    async def place(self, token, _idempotency_key, items):
        assert token == "customer-token"
        self.placed.append(items)
        return "SC-261210-0123"


def test_order_quantity_edit_requires_a_new_confirmation():
    async def run():
        catalog, conversations, proposals, orders = Catalog(), Conversations(), Proposals(), Orders()
        fulfillment = FulfillmentService(orders, catalog, None)
        graph = register_graph(Model(), fulfillment_tools(fulfillment), InMemorySaver())
        chat = ChatService(graph, conversations, proposals, deadline=10,
                           order_review=OrderReview(CartService(catalog), fulfillment))
        confirmation = ConfirmationService(graph, conversations, proposals, fulfillment)
        identity = Identity("customer", uuid4(), "customer-token")
        line = CartLine(id="pavement-skate-low", quantity=1, option="Black and White · EU 38")
        cart = CartSnapshot(revision=uuid4(), lines=[line])
        first = await chat.reply(identity, "Place my order", None, cart)
        thread, previous = first["thread_id"], UUID(first["proposal"]["id"])
        assert first["proposal"]["payload"]["subtotal_usd"] == 49
        reminder = await chat.reply(identity, "yes", thread, cart)
        assert "Confirm order" in reminder["reply"] and orders.placed == []
        invalid = await chat.reply(identity, "Make the quantity 11", thread, cart)
        assert "between 1 and 10" in invalid["reply"] and invalid["proposal"]["id"] == str(previous)

        revised = await chat.reply(identity, "Make the quantity 2", thread, cart)
        command = revised["cart_command"]
        assert command["operation"] == "set_quantity" and command["line"]["quantity"] == 2
        assert command["line"]["option"] == line.option
        assert (await chat.history(identity, thread))["cart_command"] == command
        with pytest.raises(ThreadUnavailable):
            await confirmation.confirm(identity, thread, previous, cart.revision)

        changed = CartSnapshot(revision=uuid4(), lines=[line.model_copy(update={"quantity": 2})])
        command_id = UUID(command["id"])
        updated = await chat.cart_ack(identity, thread, command_id, "applied", changed)
        assert updated["proposal"]["payload"]["subtotal_usd"] == 98
        assert updated["proposal"]["payload"]["items"][0]["quantity"] == 2
        replacement = UUID(updated["proposal"]["id"])
        assert replacement != previous and orders.placed == []
        assert await chat.cart_ack(identity, thread, command_id, "applied", changed) == updated
        assert (await chat.history(identity, thread))["proposal"] == updated["proposal"]
        result = await confirmation.confirm(identity, thread, replacement, changed.revision)
        assert result["reference"] == "SC-261210-0123"
        assert len(orders.placed) == 1 and orders.placed[0][0]["quantity"] == 2
        assert "proposal" not in await chat.cart_ack(identity, thread, command_id, "applied", changed)

    asyncio.run(run())


@pytest.mark.parametrize(("prior_messages", "message"), [
    ([], "Place an order for this"),
    ([
        HumanMessage(content="Place an order for this"),
        AIMessage(content="Which product would you like to order? You can tell me its name."),
    ], "The one in my cart"),
    ([
        HumanMessage(content="Place an order for this"),
        AIMessage(content="Which product would you like to order?"),
        HumanMessage(content="The one in my cart"),
        AIMessage(content="Do you want to place an order for the Sunset Coupe Die-Cast Model?"),
    ], "Yes"),
])
def test_cart_checkout_resolves_the_customer_cart_without_a_model_call(prior_messages, message):
    class CartModel(Model):
        async def ainvoke(self, messages):
            last = messages[-1]
            if isinstance(last, ToolMessage) and last.name == "view_cart":
                return AIMessage(content="Your cart contains one Sunset Coupe Die-Cast Model.")
            assert last.content == "Is there any product in my cart?"
            return AIMessage(content="", tool_calls=[{"name": "view_cart", "args": {}, "id": "cart"}])

    async def run():
        catalog, conversations, proposals, orders = Catalog(), Conversations(), Proposals(), Orders()
        fulfillment = FulfillmentService(orders, catalog, None)
        cart_service = CartService(catalog)
        graph = register_graph(CartModel(), cart_tools(cart_service) + fulfillment_tools(fulfillment), InMemorySaver())
        chat = ChatService(graph, conversations, proposals, deadline=10,
                           order_review=OrderReview(cart_service, fulfillment))
        identity = Identity("customer", uuid4(), "customer-token")
        line = CartLine(id=SUNSET_COUPE["id"], quantity=1, option="Cream · One size")
        cart = CartSnapshot(revision=uuid4(), lines=[line])
        contents = await chat.reply(identity, "Is there any product in my cart?", None, cart)
        assert "Sunset Coupe" in contents["reply"]
        thread = contents["thread_id"]
        if prior_messages:
            await graph.aupdate_state(chat.config(thread), {"messages": prior_messages}, as_node="model")
        result = await chat.reply(identity, message, thread, cart)
        review = result["proposal"]
        assert review["payload"]["items"][0]["id"] == SUNSET_COUPE["id"]
        assert review["payload"]["cart_revision"] == str(cart.revision)
        assert review["payload"]["subtotal_usd"] == 18 and orders.placed == []
        reminder = await chat.reply(identity, "Yes", thread, cart)
        assert "Confirm order" in reminder["reply"] and orders.placed == []
        confirmation = ConfirmationService(graph, conversations, proposals, fulfillment)
        completed = await confirmation.confirm(identity, thread, UUID(review["id"]), cart.revision)
        assert completed["cleared_cart_revision"] == str(cart.revision)
        assert len(orders.placed) == 1

    asyncio.run(run())


@pytest.mark.parametrize("message", [
    "place an order for: Porch Cat Vinyl Figure · Cream",
    "place an order for: Porch Cat Vinyl Figure Cream",
    "yep place the order for it",
    "place order for this cat",
])
def test_named_order_uses_one_catalog_item_and_leaves_the_cart_alone(message):
    class ShoppingModel(Model):
        async def ainvoke(self, messages):
            if messages[-1].type == "tool":
                return AIMessage(content="Here is the figure.")
            assert messages[-1].content == "Show me the cat figure"
            return AIMessage(content="", tool_calls=[
                {"name": "search_products", "args": {"query": "porch cat"}, "id": "search"},
            ])

    async def run():
        catalog, conversations, proposals, orders = Catalog(), Conversations(), Proposals(), Orders()
        fulfillment = FulfillmentService(orders, catalog, None)
        graph = register_graph(ShoppingModel(), catalog_tools(catalog) + fulfillment_tools(fulfillment), InMemorySaver())
        chat = ChatService(graph, conversations, proposals, deadline=10,
                           order_review=OrderReview(CartService(catalog), fulfillment))
        confirmation = ConfirmationService(graph, conversations, proposals, fulfillment)
        identity = Identity("customer", uuid4(), "customer-token")
        cart = CartSnapshot(revision=uuid4(), lines=[
            CartLine(id="pavement-skate-low", quantity=1, option="Black and White · EU 38"),
        ])
        previous_thread = None
        if "Porch Cat" not in message:
            search = await chat.reply(identity, "Show me the cat figure", None, cart)
            assert search["products"][0]["id"] == "porch-cat"
            previous_thread = search["thread_id"]
        result = await chat.reply(identity, message, previous_thread, cart)
        thread = result["thread_id"]
        review = result["proposal"]
        assert review["payload"]["subtotal_usd"] == 22
        assert [item["id"] for item in review["payload"]["items"]] == ["porch-cat"]
        assert review["payload"]["items"][0]["option"] == "Cream · One size"
        assert not result.get("cart_command") and orders.placed == []
        invalid = await chat.reply(identity, "Make the quantity 3", thread, cart)
        assert invalid["proposal"]["id"] == review["id"] and "unavailable" in invalid["reply"]
        revised = await chat.reply(identity, "Make the quantity 2", thread, cart)
        replacement = revised["proposal"]
        assert replacement["payload"]["subtotal_usd"] == 44
        assert not revised.get("cart_command") and orders.placed == []
        with pytest.raises(ThreadUnavailable):
            await confirmation.confirm(identity, thread, UUID(review["id"]), cart.revision)
        completion = await confirmation.confirm(identity, thread, UUID(replacement["id"]), cart.revision)
        assert completion["reference"] == "SC-261210-0123" and completion["cleared_cart_revision"] is None
        assert len(orders.placed) == 1 and orders.placed[0][0]["quantity"] == 2

    asyncio.run(run())


def test_a_rejected_confirmation_closes_the_review_and_chat_continues():
    async def run():
        # PostgREST reports the RPC's sqlstate 55000 (price or stock changed) as HTTP 500.
        rejected = httpx.MockTransport(lambda _request: httpx.Response(500, json={"code": "55000"}))
        async with httpx.AsyncClient(transport=rejected) as http:
            repository = FulfillmentRepository(Supabase(http, "https://store.example", "key"))
            catalog, conversations, proposals = Catalog(), Conversations(), Proposals()
            fulfillment = FulfillmentService(repository, catalog, None)
            graph = register_graph(Model(), fulfillment_tools(fulfillment), InMemorySaver())
            chat = ChatService(graph, conversations, proposals, deadline=10,
                               order_review=OrderReview(CartService(catalog), fulfillment))
            confirmation = ConfirmationService(graph, conversations, proposals, fulfillment)
            identity = Identity("customer", uuid4(), "customer-token")
            cart = CartSnapshot(revision=uuid4(), lines=[
                CartLine(id="pavement-skate-low", quantity=1, option="Black and White · EU 38"),
            ])
            first = await chat.reply(identity, "Place my order", None, cart)
            thread, proposal = first["thread_id"], UUID(first["proposal"]["id"])

            result = await confirmation.confirm(identity, thread, proposal, cart.revision)
            assert "no longer available" in result["reply"] and "reference" not in result
            assert (await proposals.get(thread, identity.identifier, proposal))["state"] == "finished"
            assert (await chat.history(identity, thread))["proposal"] is None
            reply = await chat.reply(identity, "Can I ship to Canada?", thread, cart)
            assert reply["reply"] == "Yes, ShopCompass ships to Canada."

    asyncio.run(run())


@pytest.mark.parametrize("action", ["button", "chat cancellation", "new question"])
def test_unconfirmed_order_can_be_dismissed_and_chat_can_continue(action):
    async def run():
        catalog, conversations, proposals, orders = Catalog(), Conversations(), Proposals(), Orders()
        fulfillment = FulfillmentService(orders, catalog, None)
        graph = register_graph(Model(), fulfillment_tools(fulfillment), InMemorySaver())
        chat = ChatService(graph, conversations, proposals, deadline=10,
                           order_review=OrderReview(CartService(catalog), fulfillment))
        confirmation = ConfirmationService(graph, conversations, proposals, fulfillment)
        identity = Identity("customer", uuid4(), "customer-token")
        cart = CartSnapshot(revision=uuid4(), lines=[
            CartLine(id="pavement-skate-low", quantity=1, option="Black and White · EU 38"),
        ])
        first = await chat.reply(identity, "Place my order", None, cart)
        thread, previous = first["thread_id"], UUID(first["proposal"]["id"])
        with pytest.raises(ThreadUnavailable):
            await chat.cancel_review(Identity("customer", uuid4(), "other-token"), thread, previous)

        if action == "button":
            result = await chat.cancel_review(identity, thread, previous)
            assert result == await chat.cancel_review(identity, thread, previous)
            assert result["reply"] == "Review cancelled. Your cart is unchanged."
        elif action == "chat cancellation":
            result = await chat.reply(identity, "Never mind", thread, cart)
            assert result["reply"] == "Review cancelled. Your cart is unchanged."
        else:
            result = await chat.reply(identity, "Can I ship to Canada?", thread, cart)
            assert result["reply"] == "Yes, ShopCompass ships to Canada."
        assert not result.get("proposal") and not result.get("cart_command")
        assert (await chat.history(identity, thread))["proposal"] is None
        with pytest.raises(ThreadUnavailable):
            await confirmation.confirm(identity, thread, previous, cart.revision)

        reply = await chat.reply(identity, "Can I ship to Canada?", thread, cart)
        assert reply["reply"] == "Yes, ShopCompass ships to Canada."
        retry = await chat.reply(identity, "Place my order", thread, cart)
        assert retry["proposal"]["payload"]["subtotal_usd"] == 49
        assert retry["proposal"]["id"] != str(previous) and orders.placed == []

    asyncio.run(run())

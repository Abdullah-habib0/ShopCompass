import asyncio
from collections.abc import AsyncIterator
from contextlib import aclosing
from time import monotonic
from uuid import UUID, uuid4

from langchain_core.messages import HumanMessage
from langgraph.types import Command

from app.agent.approval import current_proposal, proposal_expired, public_proposal
from app.agent.cart_pause import cart_expired, matches_change
from app.agent.graph import TurnContext
from app.agent.intents import is_approval_reply, is_review_cancellation
from app.repositories.conversations import Conversations, Identity, ThreadBusy, ThreadUnavailable
from app.repositories.proposals import Proposals
from app.services.cart import CartSnapshot
from app.services.chat_presentation import chat_messages, latest_answer
from app.services.chat_stream import graph_events
from app.services.order_review import OrderReview

REVIEW_CANCELLED = "Review cancelled. Your cart is unchanged."

class UsageLimitExceeded(Exception):
    """A ShopCompass usage window cannot accept another request."""

    def __init__(self, detail: str, retry_after: int):
        super().__init__(detail)
        self.retry_after = retry_after


class ChatService:
    def __init__(
        self, graph, conversations: Conversations, proposals: Proposals,
        *, deadline: int, daily_tokens: int, order_review: OrderReview | None = None,
    ):
        self.graph, self.conversations, self.proposals = graph, conversations, proposals
        self.deadline, self.daily_tokens = deadline, daily_tokens
        self.order_review = order_review

    def config(self, thread: UUID) -> dict:
        return {"configurable": {"thread_id": str(thread)}, "recursion_limit": 18}

    async def limit(self, identity: Identity) -> None:
        limit = 10 if identity.kind == "customer" else 5
        scope = f"{identity.kind}:{identity.identifier}"
        if identity.guest_network:
            retry_after = await self.conversations.consume(f"guest-network:{identity.guest_network}", 60, 1, 20)
            if retry_after is not None:
                raise UsageLimitExceeded(f"Too many guest requests from this network. Try again in {retry_after}s.",
                                         retry_after)
        retry_after = await self.conversations.consume(scope, 60, 1, limit)
        if retry_after is not None:
            raise UsageLimitExceeded(f"Too many chat requests. Try again in {retry_after}s.", retry_after)

    async def reserve(self, amount: int) -> None:
        retry_after = await self.conversations.consume("groq:project", 86400, amount, self.daily_tokens)
        if retry_after is not None:
            raise UsageLimitExceeded("ShopCompass reached its daily assistant budget. It resets at midnight UTC.",
                                     retry_after)

    async def reply(self, identity: Identity, message: str, thread: UUID | None, cart: CartSnapshot | None) -> dict:
        async with aclosing(self.turn(identity, message, thread, cart)) as events:
            return (await anext(events))["data"]

    async def turn(
        self, identity: Identity, message: str, thread: UUID | None, cart: CartSnapshot | None,
        *, streaming: bool = False,
    ) -> AsyncIterator[dict]:
        async with asyncio.timeout(self.deadline):
            await self.limit(identity)
            thread_id = thread or uuid4()
            async with self.conversations.claim(thread_id, identity, create=thread is None):
                config = self.config(thread_id)
                context = TurnContext(self.reserve, monotonic() + self.deadline, identity.token, cart=cart)
                if thread:
                    state = await self.graph.aget_state(config)
                    proposal = current_proposal(state.values)
                    if proposal and not await self.expire_proposal(identity, thread, proposal, config):
                        response = await self.review_pending(proposal, config, context, identity, message)
                        if response:
                            yield response
                            return
                    if pending := current_cart(state.values):
                        if not cart_expired(pending):
                            yield finished(thread_id, "", cart_command=pending)
                            return
                        await self.graph.ainvoke(Command(resume={"status": "expired"}), config, context=context)
                inputs = {"messages": [HumanMessage(content=message)]}
                if streaming:
                    result = {}
                    async with aclosing(graph_events(self.graph, inputs, config, context)) as events:
                        async for event in events:
                            if event["type"] == "state":
                                result = event["data"]
                            else:
                                yield event
                else:
                    result = await self.graph.ainvoke(inputs, config, context=context)
                if proposed := current_proposal(result):
                    await self.proposals.record(thread_id, identity.identifier, proposed)
                    yield finished(thread_id, "", proposal=public_proposal(proposed))
                    return
                if command := current_cart(result):
                    yield finished(thread_id, "", cart_command=command)
                    return
                answer = latest_answer(result.get("messages", []))
                yield finished(
                    thread_id, answer.get("text") or "I couldn’t complete that request.",
                    products=answer.get("products", []), orders=answer.get("orders", []),
                )

    async def expire_proposal(self, identity: Identity, thread: UUID, proposal: dict, config: dict) -> bool:
        await self.proposals.record(thread, identity.identifier, proposal)
        if not proposal_expired(proposal):
            return False
        record = await self.proposals.get(thread, identity.identifier, UUID(proposal["id"]))
        if record and record["state"] != "pending":
            return False
        await self.graph.ainvoke(Command(resume={"reply": "This confirmation expired. Ask me to prepare it again."}), config)
        return True

    async def review_pending(
        self, proposal: dict, config: dict, context: TurnContext, identity: Identity, message: str,
    ) -> dict | None:
        thread = UUID(config["configurable"]["thread_id"])
        label = proposal["kind"]
        public = public_proposal(proposal)
        cart = context.cart
        is_order = label == "order"
        revision = proposal["payload"].get("cart_revision")
        changed = is_order and revision is not None and cart is not None and str(cart.revision) != revision
        if not changed and is_approval_reply(message):
            return finished(thread, f"Select **Confirm {label}** when you’re ready.", proposal=public)
        record = await self.proposals.get(thread, identity.identifier, UUID(proposal["id"]))
        if not record or record["state"] != "pending":
            return finished(thread, f"Select **Confirm {label}** to check its result before making changes.", proposal=public)
        if is_review_cancellation(message):
            await self.dismiss_review(config, REVIEW_CANCELLED)
            return finished(thread, REVIEW_CANCELLED)
        edit = None
        if is_order and not changed and self.order_review:
            edit = await self.order_review.quantity_change(proposal, message, cart)
        if edit and "error" in edit:
            return finished(thread, edit["error"], proposal=public)
        await self.dismiss_review(config, f"I closed the previous {label} review.")
        if edit is None:
            return None
        if updated := edit.get("proposal"):
            return await self.refresh_catalog_review(thread, config, identity, message, updated)
        directive = edit["cart_directive"]
        await self.graph.ainvoke({
            "messages": [HumanMessage(content=message)],
            "pending_cart": {"directive": directive, "review_order": True},
        }, config, context=context)
        return finished(thread, "", cart_command=directive)

    async def refresh_catalog_review(
        self, thread: UUID, config: dict, identity: Identity, message: str, proposal: dict,
    ) -> dict:
        await self.graph.ainvoke({
            "messages": [HumanMessage(content=message)], "pending_proposal": {"proposal": proposal},
        }, config)
        await self.proposals.record(thread, identity.identifier, proposal)
        return finished(thread, "I updated the quantity. Review the new order below.", proposal=public_proposal(proposal))

    async def dismiss_review(self, config: dict, reply: str) -> None:
        await self.graph.ainvoke(Command(resume={"reply": reply, "dismissed": True}), config)

    async def cancel_review(self, identity: Identity, thread: UUID, proposal_id: UUID) -> dict:
        """Dismiss an unconfirmed review while holding the same lock used for confirmation."""
        if identity.kind != "customer" or not identity.token:
            raise ThreadUnavailable()
        async with self.conversations.claim(thread, identity):
            config = self.config(thread)
            state = (await self.graph.aget_state(config)).values
            if state.get("dismissed_proposal") == str(proposal_id):
                return {"thread_id": thread, "reply": REVIEW_CANCELLED}
            proposal = current_proposal(state)
            if not proposal or proposal["id"] != str(proposal_id):
                raise ThreadUnavailable()
            record = await self.proposals.get(thread, identity.identifier, proposal_id)
            if not record:
                raise ThreadUnavailable()
            if record["state"] != "pending":
                raise ThreadBusy()
            await self.dismiss_review(config, REVIEW_CANCELLED)
            return {"thread_id": thread, "reply": REVIEW_CANCELLED}

    async def history(self, identity: Identity, thread: UUID) -> dict:
        async with self.conversations.claim(thread, identity):
            state = await self.graph.aget_state(self.config(thread))
            history = chat_messages(state.values.get("messages", []))[-40:]

            proposal = current_proposal(state.values)
            if proposal:
                await self.proposals.record(thread, identity.identifier, proposal)
            return {"messages": history, "cart_command": current_cart(state.values),
                    "proposal": public_proposal(proposal) if proposal else None}

    async def cart_ack(self, identity: Identity, thread: UUID, command: UUID, status: str, cart: CartSnapshot) -> dict:
        async with self.conversations.claim(thread, identity):
            config = self.config(thread)
            state = await self.graph.aget_state(config)
            receipt = state.values.get("cart_receipt")
            if receipt and receipt["id"] == str(command):
                return await self.cart_ack_result(thread, identity, state.values)
            pending = current_cart(state.values)
            if not pending or pending["id"] != str(command):
                raise ThreadUnavailable()
            if cart_expired(pending):
                status = "expired"
            if status == "applied" and not matches_change(pending, cart):
                status = "rejected"
            resume = {"status": status}
            if status == "applied" and state.values["pending_cart"].get("review_order") and self.order_review:
                review = await self.order_review.refresh(cart)
                if proposal := review.get("proposal"):
                    resume.update(proposal=proposal, reply="I updated the quantity. Review the new order below.")
                else:
                    resume["reply"] = f"Your cart was updated. {review['error']}"
            context = TurnContext(self.reserve, monotonic() + self.deadline, identity.token, cart=cart)
            result = await self.graph.ainvoke(Command(resume=resume), config, context=context)
            return await self.cart_ack_result(thread, identity, result)

    async def cart_ack_result(self, thread: UUID, identity: Identity, state: dict) -> dict:
        receipt = state["cart_receipt"]
        result = {"thread_id": thread, "reply": receipt["reply"]}
        proposal = current_proposal(state)
        if proposal and proposal["id"] == receipt.get("proposal_id"):
            await self.proposals.record(thread, identity.identifier, proposal)
            result["proposal"] = public_proposal(proposal)
        return result

    async def delete(self, identity: Identity, thread: UUID) -> None:
        async with self.conversations.claim(thread, identity) as connection:
            await self.graph.checkpointer.adelete_thread(str(thread))
            await connection.execute("delete from conversations where id=%s", (thread,))


def current_cart(state: dict) -> dict | None:
    pending = state.get("pending_cart")
    return pending["directive"] if pending else None


def finished(thread: UUID, reply: str, **fields) -> dict:
    return {"type": "result", "data": {"thread_id": thread, "reply": reply, **fields}}

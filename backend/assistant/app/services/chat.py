import asyncio
from time import monotonic
from uuid import UUID, uuid4

from langchain_core.messages import AIMessage, HumanMessage
from langgraph.types import Command

from app.agent.approval import current_proposal, proposal_expired, public_proposal
from app.agent.cart_pause import cart_expired, matches_change
from app.agent.graph import BudgetExceeded, TurnContext
from app.repositories.conversations import Conversations, Identity, ThreadUnavailable
from app.repositories.proposals import Proposals
from app.services.cart import CartSnapshot


class ChatService:
    def __init__(self, graph, conversations: Conversations, proposals: Proposals, *, deadline: int, daily_tokens: int):
        self.graph, self.conversations, self.proposals = graph, conversations, proposals
        self.deadline, self.daily_tokens = deadline, daily_tokens

    def config(self, thread: UUID) -> dict:
        return {"configurable": {"thread_id": str(thread)}, "recursion_limit": 18}

    async def limit(self, identity: Identity) -> None:
        limit = 10 if identity.kind == "customer" else 5
        scope = f"{identity.kind}:{identity.identifier}"
        if identity.guest_network and not await self.conversations.consume(
            f"guest-network:{identity.guest_network}", 60, 1, 20
        ):
            raise BudgetExceeded()
        if not await self.conversations.consume(scope, 60, 1, limit):
            raise BudgetExceeded()

    async def reserve(self, amount: int) -> None:
        if not await self.conversations.consume("groq:project", 86400, amount, self.daily_tokens):
            raise BudgetExceeded()

    async def reply(self, identity: Identity, message: str, thread: UUID | None, cart: CartSnapshot | None) -> dict:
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
                        return {"thread_id": thread, "reply": "", "proposal": public_proposal(proposal)}
                    if pending := current_cart(state.values):
                        if not cart_expired(pending):
                            return {"thread_id": thread_id, "reply": "", "cart_command": pending}
                        await self.graph.ainvoke(Command(resume={"status": "expired"}), config, context=context)
                result = await self.graph.ainvoke({"messages": [HumanMessage(content=message)]}, config, context=context)
                if proposed := current_proposal(result):
                    await self.proposals.record(thread_id, identity.identifier, proposed)
                    return {"thread_id": thread_id, "reply": "", "proposal": public_proposal(proposed)}
                if command := current_cart(result):
                    return {"thread_id": thread_id, "reply": "", "cart_command": command}
                reply = reply_text(result["messages"][-1]) or "I couldn’t complete that request."
                return {"thread_id": thread_id, "reply": reply, "products": list(context.products.values())}

    async def expire_proposal(self, identity: Identity, thread: UUID, proposal: dict, config: dict) -> bool:
        await self.proposals.record(thread, identity.identifier, proposal)
        if not proposal_expired(proposal):
            return False
        record = await self.proposals.get(thread, identity.identifier, UUID(proposal["id"]))
        if record and record["state"] != "pending":
            return False
        await self.graph.ainvoke(Command(resume={"reply": "This confirmation expired. Ask me to prepare it again."}), config)
        return True

    async def history(self, identity: Identity, thread: UUID) -> dict:
        async with self.conversations.claim(thread, identity):
            state = await self.graph.aget_state(self.config(thread))
            messages = state.values.get("messages", [])
            history = [
                {"role": "customer" if isinstance(message, HumanMessage) else "assistant", "text": reply_text(message)}
                for message in messages[-40:]
                if isinstance(message, HumanMessage)
                or (isinstance(message, AIMessage) and not message.tool_calls and reply_text(message))
            ]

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
                return {"thread_id": thread, "reply": receipt["reply"]}
            pending = current_cart(state.values)
            if not pending or pending["id"] != str(command):
                raise ThreadUnavailable()
            if cart_expired(pending):
                status = "expired"
            if status == "applied" and not matches_change(pending, cart):
                status = "rejected"
            context = TurnContext(self.reserve, monotonic() + self.deadline, identity.token, cart=cart)
            result = await self.graph.ainvoke(Command(resume={"status": status}), config, context=context)
            return {"thread_id": thread, "reply": result["cart_receipt"]["reply"]}

    async def delete(self, identity: Identity, thread: UUID) -> None:
        async with self.conversations.claim(thread, identity) as connection:
            await self.graph.checkpointer.adelete_thread(str(thread))
            await connection.execute("delete from conversations where id=%s", (thread,))


def current_cart(state: dict) -> dict | None:
    pending = state.get("pending_cart")
    return pending["directive"] if pending else None


def reply_text(message) -> str:
    if isinstance(message.content, str):
        return message.content
    return "".join(
        block.get("text", "") for block in message.content
        if isinstance(block, dict) and block.get("type") == "text" and isinstance(block.get("text"), str)
    )

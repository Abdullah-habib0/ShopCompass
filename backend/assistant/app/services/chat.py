import asyncio
from time import monotonic
from uuid import UUID, uuid4

from langchain_core.messages import AIMessage, HumanMessage

from app.agent.graph import BudgetExceeded, TurnContext
from app.repositories.conversations import Conversations, Identity


class ChatService:
    def __init__(self, graph, conversations: Conversations, *, deadline: int, daily_tokens: int):
        self.graph, self.conversations = graph, conversations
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

    async def reply(self, identity: Identity, message: str, thread: UUID | None) -> dict:
        async with asyncio.timeout(self.deadline):
            await self.limit(identity)
            thread_id = thread or uuid4()
            async with self.conversations.claim(thread_id, identity, create=thread is None):
                context = TurnContext(self.reserve, monotonic() + self.deadline, identity.token)
                result = await self.graph.ainvoke(
                    {"messages": [HumanMessage(content=message)]}, self.config(thread_id), context=context,
                )
                reply = reply_text(result["messages"][-1]) or "I couldn’t complete that request."
                return {"thread_id": thread_id, "reply": reply, "products": list(context.products.values())}

    async def history(self, identity: Identity, thread: UUID) -> list[dict]:
        async with self.conversations.claim(thread, identity):
            state = await self.graph.aget_state(self.config(thread))
            messages = state.values.get("messages", [])
            return [
                {"role": "customer" if isinstance(message, HumanMessage) else "assistant", "text": reply_text(message)}
                for message in messages[-40:]
                if isinstance(message, HumanMessage)
                or (isinstance(message, AIMessage) and not message.tool_calls and reply_text(message))
            ]

    async def delete(self, identity: Identity, thread: UUID) -> None:
        async with self.conversations.claim(thread, identity) as connection:
            await self.graph.checkpointer.adelete_thread(str(thread))
            await connection.execute("delete from conversations where id=%s", (thread,))


def reply_text(message) -> str:
    if isinstance(message.content, str):
        return message.content
    return "".join(
        block.get("text", "") for block in message.content
        if isinstance(block, dict) and block.get("type") == "text" and isinstance(block.get("text"), str)
    )

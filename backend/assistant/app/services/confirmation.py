from uuid import UUID

from langgraph.types import Command

from app.agent.approval import current_proposal, proposal_expired
from app.repositories.conversations import Conversations, Identity, ThreadUnavailable
from app.repositories.proposals import Proposals
from app.services.fulfillment import FulfillmentService

REVIEW_AGAIN = {"reply": "The proposal is no longer available. Ask me to prepare it again."}


class ConfirmationService:
    def __init__(
        self, graph, conversations: Conversations, proposals: Proposals, fulfillment: FulfillmentService,
    ):
        self.graph, self.conversations = graph, conversations
        self.proposals, self.fulfillment = proposals, fulfillment

    async def confirm(self, identity: Identity, thread: UUID, proposal: UUID, cart_revision: UUID | None) -> dict:
        if identity.kind != "customer" or not identity.token:
            raise ThreadUnavailable()
        async with self.conversations.claim(thread, identity):
            record = await self.proposals.get(thread, identity.identifier, proposal)
            if not record:
                raise ThreadUnavailable()
            config = {"configurable": {"thread_id": str(thread)}}
            state = await self.graph.aget_state(config)
            pending = current_proposal(state.values)
            result = record["result"]
            is_current = pending and pending["id"] == str(proposal)
            if result is None:
                if not is_current:
                    raise ThreadUnavailable()
                result = await self.execute(identity, thread, proposal, cart_revision, record, pending)
            if is_current:
                await self.graph.ainvoke(Command(resume=result), config)
            return {"thread_id": thread, **result}

    async def execute(
        self, identity: Identity, thread: UUID, proposal: UUID, cart_revision: UUID | None,
        record: dict, pending: dict,
    ) -> dict:
        if record["state"] == "pending":
            if proposal_expired(pending):
                return REVIEW_AGAIN
            reviewed_revision = record["payload"].get("cart_revision")
            if reviewed_revision is not None and reviewed_revision != str(cart_revision):
                return {"reply": "Your cart changed. Ask me to prepare the updated order."}
            if not await self.proposals.claim(thread, identity.identifier, proposal):
                return REVIEW_AGAIN
        result = await self.fulfillment.execute(identity.token, record)
        await self.proposals.finish(thread, identity.identifier, proposal, result)
        return result

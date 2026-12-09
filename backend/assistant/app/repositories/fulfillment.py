from uuid import UUID

from app.clients.supabase import Supabase


class FulfillmentRepository:
    def __init__(self, store: Supabase):
        self.store = store

    async def place(self, token: str, request_id: UUID, items: list[dict]) -> object:
        return await self.store.rpc("place_demo_order", {"p_request_id": str(request_id), "p_items": items}, token)

    async def consolidate(self, token: str, references: list[str], destination: str) -> object:
        return await self.store.rpc("consolidate_demo_orders", {
            "p_references": references, "p_destination": destination,
        }, token)

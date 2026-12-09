from app.clients.supabase import Supabase


class FavoritesRepository:
    def __init__(self, store: Supabase):
        self.store = store

    async def ids(self, token: str, count: int) -> list[str]:
        rows = await self.store.query("customer_favorites", {
            "select": "product_id", "order": "created_at.desc,product_id", "limit": str(count),
        }, token)
        return [row["product_id"] for row in rows]

    async def save(self, token: str, product_id: str) -> None:
        await self.store.insert_if_missing("customer_favorites", {"product_id": product_id}, token)

    async def remove(self, token: str, product_id: str) -> None:
        await self.store.delete("customer_favorites", {"product_id": f"eq.{product_id}"}, token)

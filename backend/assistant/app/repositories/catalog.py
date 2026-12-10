from app.clients.supabase import Supabase

PRODUCT_COLUMNS = "id,name,category,price,stock,rating,sold,image,option_label"
NAME_LOOKUP_BATCH_SIZE = 20


class CatalogRepository:
    def __init__(self, store: Supabase):
        self.store = store

    async def search(self, query: dict) -> object:
        return await self.store.rpc("search_shopcompass_catalog", query)

    async def products(self, ids: list[str]) -> list:
        return await self.store.query("catalog_products", {
            "select": PRODUCT_COLUMNS,
            "id": "in.(" + ",".join(ids) + ")",
            "marketplace": "eq.false",
        })

    async def names(self, ids: list[str]) -> list:
        """Read names for saved order lines by exact catalog ID."""
        rows = []
        for start in range(0, len(ids), NAME_LOOKUP_BATCH_SIZE):
            batch = ids[start:start + NAME_LOOKUP_BATCH_SIZE]
            rows.extend(await self.store.query("catalog_products", {
                "select": "id,name", "id": "in.(" + ",".join(batch) + ")",
            }))
        return rows

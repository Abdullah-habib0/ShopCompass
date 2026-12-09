from app.clients.supabase import Supabase

PRODUCT_COLUMNS = "id,name,category,price,stock,rating,sold,image,option_label"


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

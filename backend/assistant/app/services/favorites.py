from app.repositories.favorites import FavoritesRepository
from app.services.catalog import CatalogService


class FavoritesService:
    def __init__(self, repository: FavoritesRepository, catalog: CatalogService):
        self.repository, self.catalog = repository, catalog

    async def list(self, token: str, count: int) -> dict:
        ids = await self.repository.ids(token, count)
        result = await self.catalog.details(ids) if ids else {"products": []}
        return {**result, "href": "/favorites"}

    async def save(self, token: str, product_id: str) -> dict:
        product = await self.catalog.details([product_id])
        if not product["products"]:
            return {"error": "That product could not be found in the catalog."}
        await self.repository.save(token, product_id)
        return {"product_id": product_id, "saved": True, "href": "/favorites"}

    async def remove(self, token: str, product_id: str) -> dict:
        await self.repository.remove(token, product_id)
        return {"product_id": product_id, "saved": False, "href": "/favorites"}

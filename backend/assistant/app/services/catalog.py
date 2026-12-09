from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.repositories.catalog import CatalogRepository

ProductId = Annotated[str, Field(max_length=128, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
Category = Literal["Fashion", "Sneakers", "Electronics", "Home", "Beauty", "Collectibles"]


class CatalogProduct(BaseModel):
    id: ProductId
    name: Annotated[str, Field(min_length=1, max_length=200)]
    category: Category
    price: Annotated[float, Field(gt=0, le=1_000_000)]
    stock: Literal["In stock", "Low stock", "Out of stock"]
    rating: Annotated[float, Field(ge=0, le=5)]
    sold: Annotated[int, Field(ge=0)]
    image: Annotated[int, Field(ge=0)]
    option_label: Annotated[str, Field(max_length=100)] | None = None


class CatalogPage(BaseModel):
    total: int
    items: list[CatalogProduct]


class CatalogService:
    def __init__(self, repository: CatalogRepository):
        self.repository = repository

    async def search(self, query: str, category: str, max_price: float | None, in_stock: bool) -> dict:
        page = CatalogPage.model_validate(await self.repository.search({
            "p_query": query.strip(), "p_category": category, "p_max": max_price or 1_000_000,
            "p_in_stock": in_stock, "p_marketplace": False,
        }))
        return {"total": page.total, "products": [self.result(item) for item in page.items[:6]]}

    async def details(self, ids: list[str]) -> dict:
        products = [CatalogProduct.model_validate(row) for row in await self.repository.products(ids)]
        by_id = {product.id: product for product in products}
        return {
            "products": [self.result(by_id[item]) for item in dict.fromkeys(ids) if item in by_id],
            "missing_ids": [item for item in dict.fromkeys(ids) if item not in by_id],
        }

    @staticmethod
    def result(product: CatalogProduct) -> dict:
        return {**product.model_dump(), "currency": "USD", "href": f"/products/{product.id}"}

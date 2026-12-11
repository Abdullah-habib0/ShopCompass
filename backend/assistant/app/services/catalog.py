from re import findall
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.clients.supabase import StoreUnavailable
from app.repositories.catalog import CatalogRepository

ProductId = Annotated[str, Field(max_length=128, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
Category = Literal["Fashion", "Sneakers", "Electronics", "Home", "Beauty", "Collectibles"]
SEARCH_PRODUCT_LIMIT = 3


def product_words(value: str) -> str:
    return " ".join(findall(r"\w+", value.casefold()))


def matching_product(query: str, products: list[dict]) -> dict | None:
    """Match a catalog ID, full name, or unique multi-word name prefix."""
    query = product_words(query)
    matches = [p for p in products if query in (product_words(p["name"]), product_words(p["id"]))]
    if not matches and " " in query:
        matches = [p for p in products if product_words(p["name"]).startswith(query + " ")]
    return matches[0] if len(matches) == 1 else None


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


class CatalogName(BaseModel):
    id: ProductId
    name: Annotated[str, Field(min_length=1, max_length=200)]


class CatalogService:
    def __init__(self, repository: CatalogRepository):
        self.repository = repository

    async def search(self, query: str, category: str, max_price: float | None, in_stock: bool) -> dict:
        page = CatalogPage.model_validate(await self.repository.search({
            "p_query": query.strip(), "p_category": category, "p_max": max_price or 1_000_000,
            "p_in_stock": in_stock, "p_marketplace": False,
        }))
        return {"total": page.total, "products": [self.result(item) for item in page.items[:SEARCH_PRODUCT_LIMIT]]}

    async def details(self, ids: list[str]) -> dict:
        products = [CatalogProduct.model_validate(row) for row in await self.repository.products(ids)]
        by_id = {product.id: product for product in products}
        return {
            "products": [self.result(by_id[item]) for item in dict.fromkeys(ids) if item in by_id],
            "missing_ids": [item for item in dict.fromkeys(ids) if item not in by_id],
        }

    async def names_by_id(self, ids: list[str]) -> dict[str, str]:
        """Resolve saved order IDs to catalog names without any marketplace search."""
        try:
            rows = await self.repository.names(ids)
        except StoreUnavailable:
            # An unavailable catalog should not hide order statuses or quantities.
            return {}
        products = [CatalogName.model_validate(row) for row in rows]
        return {product.id: product.name for product in products}

    @staticmethod
    def result(product: CatalogProduct) -> dict:
        return {**product.model_dump(), "currency": "USD", "href": f"/products/{product.id}"}

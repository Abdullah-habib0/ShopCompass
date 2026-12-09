from typing import Annotated

from langchain_core.tools import tool
from pydantic import Field

from app.services.catalog import CatalogService, Category, ProductId


def catalog_tools(service: CatalogService) -> list:
    @tool
    async def search_products(
        query: Annotated[str, Field(max_length=100)] = "",
        category: Category | None = None,
        max_price_usd: Annotated[float, Field(gt=0, le=1_000_000)] | None = None,
        in_stock: bool = False,
    ) -> dict:
        """Find ShopCompass catalog products, optionally by category, budget in USD, and availability."""
        return await service.search(query, category or "", max_price_usd, in_stock)

    @tool
    async def get_product(product_id: ProductId) -> dict:
        """Get the catalog price, availability, and listing details for one exact ShopCompass product ID."""
        return await service.details([product_id])

    @tool
    async def compare_products(product_ids: Annotated[list[ProductId], Field(min_length=2, max_length=4)]) -> dict:
        """Compare two to four identified catalog products by price, stock, rating, and known attributes."""
        return await service.details(product_ids)

    return [search_products, get_product, compare_products]

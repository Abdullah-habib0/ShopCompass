from typing import Annotated

from langchain_core.tools import tool
from pydantic import Field

from app.services.catalog import ProductId
from app.services.favorites import FavoritesService
from app.tools.orders import SIGN_IN, CustomerToken


def favorite_tools(service: FavoritesService) -> list:
    @tool
    async def list_favorites(
        count: Annotated[int, Field(ge=1, le=8)] = 5, customer_token: CustomerToken = None
    ) -> dict:
        """List products in the signed-in customer's favorites."""
        return await service.list(customer_token, count) if customer_token else SIGN_IN

    @tool
    async def save_favorite(product_id: ProductId, customer_token: CustomerToken = None) -> dict:
        """Save an exact catalog product to favorites on a clear customer request."""
        return await service.save(customer_token, product_id) if customer_token else SIGN_IN

    @tool
    async def remove_favorite(product_id: ProductId, customer_token: CustomerToken = None) -> dict:
        """Remove an exact product from favorites on a clear customer request."""
        return await service.remove(customer_token, product_id) if customer_token else SIGN_IN

    return [list_favorites, save_favorite, remove_favorite]

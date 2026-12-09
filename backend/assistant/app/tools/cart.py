from typing import Annotated

from langchain_core.tools import InjectedToolArg, tool

from app.services.cart import CartLine, CartService, CartSnapshot, Option, Quantity
from app.services.catalog import ProductId

BrowserCart = Annotated[CartSnapshot | None, InjectedToolArg]
CART_UNAVAILABLE = {"error": "Open your cart in the storefront to continue."}


def cart_tools(service: CartService) -> list:
    @tool
    async def view_cart(cart_snapshot: BrowserCart = None) -> dict:
        """View the current storefront cart using the latest browser snapshot."""
        return await service.view(cart_snapshot) if cart_snapshot is not None else CART_UNAVAILABLE

    @tool
    async def add_to_cart(
        product_id: ProductId, quantity: Quantity = 1, option: Option = "default",
        cart_snapshot: BrowserCart = None,
    ) -> dict:
        """Add a product to the storefront cart. Ask for a size or option if the tool needs one."""
        if cart_snapshot is None:
            return CART_UNAVAILABLE
        return await service.prepare(cart_snapshot, "add", CartLine(id=product_id, quantity=quantity, option=option))

    @tool
    async def set_cart_quantity(
        product_id: ProductId, quantity: Quantity, cart_snapshot: BrowserCart = None,
    ) -> dict:
        """Set the total quantity of an identified product already in the storefront cart."""
        if cart_snapshot is None:
            return CART_UNAVAILABLE
        return await service.prepare(cart_snapshot, "set_quantity", CartLine(
            id=product_id, quantity=quantity, option="default",
        ))

    @tool
    async def remove_from_cart(product_id: ProductId, cart_snapshot: BrowserCart = None) -> dict:
        """Remove an identified product from the storefront cart."""
        if cart_snapshot is None:
            return CART_UNAVAILABLE
        return await service.prepare(cart_snapshot, "remove", CartLine(id=product_id, quantity=1, option="default"))

    return [view_cart, add_to_cart, set_cart_quantity, remove_from_cart]

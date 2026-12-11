from re import IGNORECASE, compile

from pydantic import ValidationError

from app.services.cart import CartLine, CartService, CartSnapshot
from app.services.fulfillment import FulfillmentService

QUANTITY_CHANGE = compile(
    r"(?:(?:please|(?:can|could|would) you)\s+)?(?:make|set|change|update)\s+"
    r"(?:(?:the\s+)?quantity|it)\s+(?:to\s+)?([0-9]{1,3})(?:\s+please)?[.!?]*",
    IGNORECASE,
)


class OrderReview:
    def __init__(self, cart_service: CartService, fulfillment: FulfillmentService):
        self.cart_service = cart_service
        self.fulfillment = fulfillment

    async def quantity_change(self, proposal: dict, message: str, cart: CartSnapshot | None) -> dict | None:
        """Revise a single-item review or prepare a cart command for a quantity edit."""
        match = QUANTITY_CHANGE.fullmatch(message.strip())
        if proposal["kind"] != "order" or match is None:
            return None
        payload = proposal["payload"]
        revision = payload["cart_revision"]
        if revision is not None and (not cart or str(cart.revision) != revision):
            return {"error": "Your cart has changed. Ask me to prepare a new order."}
        if len(payload["items"]) != 1:
            return {"error": "This order has multiple products. Change the quantity in your cart, then ask me to check out again."}
        item = payload["items"][0]
        try:
            line = CartLine(id=item["id"], quantity=int(match[1]), option=item["option"])
        except ValidationError:
            return {"error": "Choose a quantity between 1 and 10."}
        if line.quantity == item["quantity"]:
            return {"error": f"The review already shows a quantity of {line.quantity}."}
        if revision is None:
            return await self.fulfillment.revise_catalog_order(line.id, line.quantity, line.option)
        return await self.cart_service.prepare(cart, "set_quantity", line)

    async def refresh(self, cart: CartSnapshot) -> dict:
        """Reprice the order from the storefront's acknowledged cart."""
        return await self.fulfillment.prepare_order(cart)

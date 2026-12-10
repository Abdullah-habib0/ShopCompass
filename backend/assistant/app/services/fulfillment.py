from datetime import UTC, datetime, timedelta
from re import fullmatch
from uuid import UUID, uuid4

from app.clients.supabase import StoreRejected, StoreUnavailable
from app.repositories.fulfillment import FulfillmentRepository
from app.services.cart import CartSnapshot, accepted_options
from app.services.catalog import CatalogService
from app.services.orders import Destination, OrdersService

REFERENCE_SUFFIX = r"\d{6}-(?:\d{4}|[A-F0-9]{16})"


class FulfillmentService:
    def __init__(self, repository: FulfillmentRepository, catalog: CatalogService, orders: OrdersService):
        self.repository, self.catalog, self.orders = repository, catalog, orders

    async def prepare_order(self, cart: CartSnapshot) -> dict:
        if not cart.lines:
            return {"error": "Your cart is empty."}
        products = (await self.catalog.details([line.id for line in cart.lines]))["products"]
        by_id = {product["id"]: product for product in products}
        items = []
        for line in cart.lines:
            product = by_id.get(line.id)
            if not product or product["stock"] == "Out of stock":
                return {"error": "A product is no longer available. Review your cart."}
            if line.option not in accepted_options(product) or (product["stock"] == "Low stock" and line.quantity > 2):
                return {"error": "An option or quantity is no longer available. Review your cart."}
            items.append({**line.model_dump(), "price": product["price"], "name": product["name"]})
        cents = sum(round(item["price"] * 100) * item["quantity"] for item in items)
        return proposal("order", {
            "items": items, "subtotal_usd": cents / 100, "cart_revision": str(cart.revision),
        })

    async def prepare_parcel(self, token: str, references: list[str], destination: Destination) -> dict:
        quote = await self.orders.estimate(token, references, destination)
        if "error" in quote:
            return quote
        return proposal("parcel", {"references": sorted(ref.upper() for ref in references), "destination": destination})

    async def execute(self, token: str, record: dict) -> dict:
        payload = record["payload"]
        order = record["kind"] == "order"
        try:
            if order:
                items = [{k: item[k] for k in ("id", "quantity", "option", "price")} for item in payload["items"]]
                reference = await self.repository.place(token, UUID(str(record["idempotency_key"])), items)
            else:
                # The parcel RPC locks selected orders and returns the parcel for an identical replay.
                reference = await self.repository.consolidate(token, payload["references"], payload["destination"])
        except StoreRejected:
            return {"reply": "The selection is no longer available. Review it before requesting a new confirmation."}
        prefix = "SC-" if order else "SCP-"
        if not isinstance(reference, str) or not fullmatch(prefix + REFERENCE_SUFFIX, reference):
            raise StoreUnavailable()
        return {
            "reply": f"{'Order placed' if order else 'Parcel created'}. Your reference is {reference}.",
            "reference": reference, "href": f"/orders/{reference}",
            "cleared_cart_revision": payload.get("cart_revision") if order else None,
        }


def proposal(kind: str, payload: dict) -> dict:
    return {"proposal": {
        "id": str(uuid4()), "idempotency_key": str(uuid4()), "kind": kind, "payload": payload,
        "expires_at": (datetime.now(UTC) + timedelta(minutes=5)).isoformat(),
    }}

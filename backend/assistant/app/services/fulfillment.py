from datetime import UTC, datetime, timedelta
from re import fullmatch
from uuid import UUID, uuid4

from app.clients.supabase import StoreRejected, StoreUnavailable
from app.repositories.fulfillment import FulfillmentRepository
from app.services.cart import CartSnapshot, accepted_options, default_option, product_options
from app.services.catalog import CatalogService, matching_product, product_words
from app.services.orders import Destination, OrdersService

REFERENCE_SUFFIX = r"\d{6}-(?:\d{4}|[A-F0-9]{16})"
PRODUCT_ID = r"[a-z0-9]+(?:-[a-z0-9]+)+"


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
        return order_proposal(items, str(cart.revision))

    async def prepare_catalog_order(self, query: str) -> dict:
        """Prepare a review for exactly one catalog listing without modifying the cart."""
        if not query:
            return {"error": "Which product would you like to order? You can tell me its name."}
        if fullmatch(PRODUCT_ID, query) and len(query) <= 128:
            products = (await self.catalog.details([query]))["products"]
        else:
            products = []
        if not products:
            products = (await self.catalog.search(query, "", None, False))["products"]
        item = matching_product(query, products)
        if not item:
            prefix = " ".join(product_words(query).split()[:3])
            if prefix and prefix != query.lower():
                products = (await self.catalog.search(prefix, "", None, False))["products"]
                item = matching_product(query, products)
        if not item:
            return {"error": "Which product would you like to order? Please use its name.", "products": products}
        option = default_option(product_options(item))
        if item["stock"] != "Out of stock" and option is None:
            return {
                "error": "Choose your size on the product page and add it to your cart, then ask me to check out.",
                "products": [item],
            }
        return catalog_order_proposal(item, 1, option)

    async def revise_catalog_order(self, product_id: str, quantity: int, option: str) -> dict:
        products = (await self.catalog.details([product_id]))["products"]
        if not products:
            return {"error": "That product is no longer available."}
        return catalog_order_proposal(products[0], quantity, option)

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


def order_proposal(items: list[dict], cart_revision: str | None) -> dict:
    cents = sum(round(item["price"] * 100) * item["quantity"] for item in items)
    return proposal("order", {"items": items, "subtotal_usd": cents / 100, "cart_revision": cart_revision})


def catalog_order_proposal(product: dict, quantity: int, option: str | None) -> dict:
    if product["stock"] == "Out of stock":
        return {"error": "That product is out of stock.", "products": [product]}
    if option not in product_options(product) or (product["stock"] == "Low stock" and quantity > 2):
        return {"error": "That option or quantity is unavailable.", "products": [product]}
    return order_proposal([{
        "id": product["id"], "name": product["name"], "price": product["price"],
        "option": option, "quantity": quantity,
    }], None)

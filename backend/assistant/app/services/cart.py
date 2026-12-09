from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.services.catalog import CatalogService, ProductId

Quantity = Annotated[int, Field(strict=True, ge=1, le=10)]
Option = Annotated[str, Field(min_length=1, max_length=80)]
Operation = Literal["add", "remove", "set_quantity"]
COLORS = {
    "Fashion": ("Sand", "Olive", "Charcoal"), "Sneakers": ("Ivory", "Sand", "Charcoal"),
    "Electronics": ("Original", "Graphite", "Blush"), "Home": ("Oat", "Sage", "Charcoal"),
    "Beauty": ("Amber",), "Collectibles": ("Cream", "Sand"),
}


class CartLine(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ProductId
    quantity: Quantity
    option: Option


class CartSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    revision: UUID | None = None
    lines: Annotated[list[CartLine], Field(max_length=20)]

    @model_validator(mode="after")
    def validate_lines(self):
        if len({line.id for line in self.lines}) != len(self.lines) or (self.lines and not self.revision):
            raise ValueError("Invalid cart snapshot.")
        return self


def product_options(product: dict) -> list[str]:
    if product["option_label"]:
        return [product["option_label"]]
    colors = COLORS[product["category"]]
    if product["stock"] == "Low stock":
        colors = colors[:2]
    sizes = ("EU 38", "EU 39", "EU 40", "EU 41") if product["category"] == "Sneakers" else ("One size",)
    if product["id"] == "ridge-jacket":
        sizes = ("S", "M", "L")
    return [f"{color} · {size}" for color in colors for size in sizes]


class CartService:
    def __init__(self, catalog: CatalogService):
        self.catalog = catalog

    async def view(self, cart: CartSnapshot) -> dict:
        products = (await self.catalog.details([line.id for line in cart.lines]))["products"] if cart.lines else []
        by_id = {product["id"]: product for product in products}
        return {"cart": [{**line.model_dump(), "product": by_id.get(line.id)} for line in cart.lines]}

    async def prepare(
        self, cart: CartSnapshot, operation: Operation, requested: CartLine
    ) -> dict:
        existing = next((line for line in cart.lines if line.id == requested.id), None)
        if operation != "add" and not existing:
            return {"error": "That product is not in your cart."}
        if operation == "remove":
            return directive(cart, operation, requested.id)
        result = await self.catalog.details([requested.id])
        if not result["products"] or result["products"][0]["stock"] == "Out of stock":
            return {"error": "That product is unavailable."}
        product = result["products"][0]
        option = existing.option if existing else requested.option
        options = product_options(product)
        if option == "default" and len({value.split(" · ")[-1] for value in options}) == 1:
            option = options[0]
        if option not in options or (existing and requested.option not in ("default", existing.option)):
            return {"error": "Choose an available option before updating the cart.", "available_options": options}
        quantity = requested.quantity + (existing.quantity if existing and operation == "add" else 0)
        limit = 2 if product["stock"] == "Low stock" else 10
        if quantity > limit or (len(cart.lines) >= 20 and not existing):
            return {"error": "That quantity exceeds available stock or the cart limit."}
        return directive(cart, operation, requested.id, {
            "id": requested.id, "option": option, "quantity": quantity,
            "name": product["name"], "price": product["price"], "limit": limit,
        })


def directive(cart: CartSnapshot, operation: Operation, product_id: str, line: dict | None = None) -> dict:
    return {
        "cart_directive": {
            "id": str(uuid4()), "operation": operation, "product_id": product_id, "line": line,
            "revision": str(cart.revision) if cart.revision else None,
            "expires_at": (datetime.now(UTC) + timedelta(seconds=60)).isoformat(),
        },
    }

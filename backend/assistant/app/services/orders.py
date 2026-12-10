import builtins
from math import ceil
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.repositories.orders import OrdersRepository
from app.services.catalog import CatalogService, ProductId

OrderReference = Annotated[str, Field(pattern=r"(?i)^SC-\d{6}-(?:\d{4}|[A-F0-9]{16})$")]
TrackingReference = Annotated[str, Field(pattern=r"(?i)^SCP?-\d{6}-(?:\d{4}|[A-F0-9]{16})$")]
Destination = Literal[
    "United States", "Canada", "United Kingdom", "Pakistan", "Australia", "Dubai, United Arab Emirates"
]
# Match the storefront's estimateShipping in lib/shipping.ts.
REGIONS = {
    "United States": (13, 8), "Canada": (14, 9), "United Kingdom": (12, 7),
    "Pakistan": (9, 6), "Australia": (16, 9), "Dubai, United Arab Emirates": (10, 5),
}
PARCEL_EVENTS = (
    ("packed_at", "Parcel packed"), ("shipped_at", "Shipped"),
    ("customs_at", "In customs"), ("delivered_at", "Delivered"),
)
PositiveNumber = Annotated[float, Field(gt=0, le=1_000_000)]
ORDER_PREVIEW_LINES = 3
OrderStatus = Literal[
    "Ordered", "Purchased", "In warehouse", "Inspecting", "Parcel packed",
    "Shipped", "In customs", "Delivered", "Issue",
]


class OrderItem(BaseModel):
    product_id: ProductId
    quantity: Annotated[int, Field(ge=1)]


class Order(BaseModel):
    reference: OrderReference
    ordered_on: str
    status: OrderStatus
    warehouse: Literal["East warehouse", "South warehouse"] | None = None
    parcel_reference: str | None = None
    consolidated_parcel_reference: str | None = None
    weight_kg: PositiveNumber
    length_cm: PositiveNumber
    width_cm: PositiveNumber
    height_cm: PositiveNumber
    customer_order_items: list[OrderItem]

    @property
    def ready(self) -> bool:
        return (self.status == "In warehouse" and bool(self.warehouse)
                and self.parcel_reference is None and self.consolidated_parcel_reference is None)

    def summary(self) -> dict:
        return {
            "reference": self.reference, "ordered_on": self.ordered_on, "status": self.status,
            "warehouse": self.warehouse, "parcel_reference": self.consolidated_parcel_reference or self.parcel_reference,
            "href": f"/orders/{self.reference}",
        }


def quote_for_orders(orders: list[Order], destination: Destination) -> dict:
    base, days = REGIONS[destination]
    weight = sum(order.weight_kg for order in orders)
    volume = sum(order.length_cm * order.width_cm * order.height_cm for order in orders)
    billable = ceil(max(weight, volume / 5000) * 2) / 2
    tiers = (
        ("Economy tracked", days + 4, days + 9, base, 6),
        ("Priority tracked", days, days + 3, base + 8, 8.5),
        ("Express courier", max(2, days - 4), days, base + 18, 12),
    )
    return {
        "destination": destination, "billable_weight_kg": billable, "currency": "USD",
        "options": [{"name": name, "business_days": [earliest, latest], "price": fee + billable * per_kg}
                    for name, earliest, latest, fee, per_kg in tiers],
        "href": "/shipping-estimator",
    }


class OrdersService:
    def __init__(self, repository: OrdersRepository, catalog: CatalogService):
        self.repository = repository
        self.catalog = catalog

    async def list(self, token: str, limit: int, *, warehouse: bool = False) -> dict:
        rows = await self.repository.orders(token, limit, warehouse=warehouse)
        orders = [Order.model_validate(row) for row in rows]
        names = await self.item_names(orders, limit=ORDER_PREVIEW_LINES)
        return {"orders": [self.describe(order, names, limit=ORDER_PREVIEW_LINES) for order in orders]}

    async def details(self, token: str, reference: str) -> dict:
        order = await self.find(token, reference)
        if not order:
            return {"error": "Order unavailable."}
        return self.describe(order, await self.item_names([order]))

    # Inside this class `list` is the method above; annotations use builtins.list so Python < 3.14,
    # which evaluates them when the class is created, does not subscript the method.
    async def item_names(self, orders: builtins.list[Order], *, limit: int | None = None) -> dict[str, str]:
        ids = dict.fromkeys(item.product_id for order in orders for item in order.customer_order_items[:limit])
        return await self.catalog.names_by_id(list(ids))

    @staticmethod
    def describe(order: Order, names: dict[str, str], *, limit: int | None = None) -> dict:
        items = [
            {"name": names.get(item.product_id), "quantity": item.quantity}
            for item in order.customer_order_items[:limit]
        ]
        if limit is None:
            for item, line in zip(items, order.customer_order_items, strict=True):
                item["product_id"] = line.product_id
        return {
            **order.summary(), "items": items,
            "additional_product_count": len(order.customer_order_items) - len(items),
        }

    async def find(self, token: str, reference: str, column: str = "reference") -> Order | None:
        rows = await self.repository.get(token, [reference.upper()], column)
        return Order.model_validate(rows[0]) if rows else None

    async def estimate(self, token: str, references: builtins.list[str], destination: Destination) -> dict:
        unique = {reference.upper() for reference in references}
        if len(unique) != len(references):
            return {"error": "Select each warehouse order once."}
        selected = [Order.model_validate(row) for row in await self.repository.get(token, sorted(unique))]
        if {order.reference for order in selected if order.ready} != unique:
            return {"error": "One or more orders are unavailable or are not ready to ship."}
        if len({order.warehouse for order in selected}) != 1:
            return {"error": "Choose items from the same warehouse."}
        return quote_for_orders(selected, destination)

    async def tracking(self, token: str, reference: str) -> dict:
        reference = reference.upper()
        is_parcel = reference.startswith("SCP-")
        if is_parcel and len(reference.rsplit("-", 1)[-1]) == 16:
            return await self.consolidated_tracking(token, reference)
        order = await self.find(token, reference, "parcel_reference" if is_parcel else "reference")
        if not order:
            return {"error": "Tracking is unavailable for that reference."}
        events = await self.repository.events(token, order.reference)
        return {**order.summary(), "tracking": list(reversed(events))}

    async def consolidated_tracking(self, token: str, reference: str) -> dict:
        rows = await self.repository.parcel(token, reference)
        if not rows:
            return {"error": "Tracking is unavailable for that reference."}
        parcel = rows[0]
        history = [{"status": status, "occurred_at": parcel[field]} for field, status in PARCEL_EVENTS
                   if parcel.get(field)]
        members = await self.repository.get(token, [reference], "consolidated_parcel_reference")
        return {"reference": reference, "destination": parcel["destination"],
                "tracking": history, "orders": [Order.model_validate(row).reference for row in members],
                "href": f"/orders/{reference}"}

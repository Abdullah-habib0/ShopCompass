from typing import Annotated

from langchain_core.tools import InjectedToolArg, tool
from pydantic import Field

from app.services.orders import Destination, OrderReference, OrdersService, TrackingReference

CustomerToken = Annotated[str | None, InjectedToolArg]
SIGN_IN = {"error": "Sign in to view your ShopCompass account information.", "href": "/sign-in"}


def order_tools(service: OrdersService) -> list:
    @tool
    async def list_orders(
        count: Annotated[int, Field(ge=1, le=8)] = 5, customer_token: CustomerToken = None
    ) -> dict:
        """List recent orders with purchased product names, quantities, status, and references."""
        return await service.list(customer_token, count) if customer_token else SIGN_IN

    @tool
    async def get_order(order_reference: OrderReference, customer_token: CustomerToken = None) -> dict:
        """Look up an order by reference and show the purchased product names and quantities."""
        return await service.details(customer_token, order_reference) if customer_token else SIGN_IN

    @tool
    async def list_warehouse_orders(
        count: Annotated[int, Field(ge=1, le=8)] = 5, customer_token: CustomerToken = None
    ) -> dict:
        """List the signed-in customer's orders ready in the warehouse, including their product names."""
        return await service.list(customer_token, count, warehouse=True) if customer_token else SIGN_IN

    @tool
    async def estimate_shipping(
        order_references: Annotated[list[OrderReference], Field(min_length=1, max_length=20)],
        destination: Destination,
        customer_token: CustomerToken = None,
    ) -> dict:
        """Estimate USD shipping rates for the customer's eligible warehouse orders and destination."""
        return await service.estimate(customer_token, order_references, destination) if customer_token else SIGN_IN

    @tool
    async def track_order_or_parcel(
        reference: TrackingReference, customer_token: CustomerToken = None
    ) -> dict:
        """Read recorded tracking events for the customer's order or consolidated parcel."""
        return await service.tracking(customer_token, reference) if customer_token else SIGN_IN

    return [list_orders, get_order, list_warehouse_orders, estimate_shipping, track_order_or_parcel]

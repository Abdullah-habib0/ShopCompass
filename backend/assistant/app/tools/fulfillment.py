from typing import Annotated

from langchain_core.tools import tool
from pydantic import Field

from app.services.fulfillment import FulfillmentService
from app.services.orders import Destination, OrderReference
from app.tools.cart import CART_UNAVAILABLE, BrowserCart
from app.tools.orders import SIGN_IN, CustomerToken


def fulfillment_tools(service: FulfillmentService) -> list:
    @tool
    async def propose_order(cart_snapshot: BrowserCart = None, customer_token: CustomerToken = None) -> dict:
        """Prepare the current cart for approval. This tool never places an order."""
        if not customer_token:
            return SIGN_IN
        return await service.prepare_order(cart_snapshot) if cart_snapshot else CART_UNAVAILABLE

    @tool
    async def propose_catalog_order(
        query: Annotated[str, Field(max_length=200)], customer_token: CustomerToken = None,
    ) -> dict:
        """Prepare a review for one named catalog product after an explicit order request."""
        if not customer_token:
            return SIGN_IN
        return await service.prepare_catalog_order(query)

    @tool
    async def propose_parcel(
        order_references: Annotated[list[OrderReference], Field(min_length=1, max_length=20)],
        destination: Destination,
        customer_token: CustomerToken = None,
    ) -> dict:
        """Prepare a consolidated parcel proposal for customer approval. It does not create the parcel."""
        if not customer_token:
            return SIGN_IN
        return await service.prepare_parcel(customer_token, order_references, destination)

    return [propose_order, propose_catalog_order, propose_parcel]

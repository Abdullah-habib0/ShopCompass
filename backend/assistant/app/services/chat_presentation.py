import json
import re
from typing import Annotated, NotRequired, TypedDict

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from pydantic import BaseModel, Field, ValidationError

from app.services.catalog import SEARCH_PRODUCT_LIMIT, CatalogProduct, CatalogService
from app.services.orders import OrderReference, OrderStatus

PRODUCT_LIMITS = {
    "search_products": SEARCH_PRODUCT_LIMIT, "propose_catalog_order": SEARCH_PRODUCT_LIMIT,
    "get_product": 1, "compare_products": 4, "list_favorites": 8,
}
ORDER_LIMITS = {"list_orders": 8, "list_warehouse_orders": 8, "get_order": 1}
TABLE_SEPARATOR = re.compile(r"\|[ \t]*:?-{3,}")


class OrderCardItem(BaseModel):
    name: str | None
    quantity: Annotated[int, Field(ge=1)]


class OrderCard(BaseModel):
    """An order as the storefront shows it in chat: product names first, the reference only in its link."""
    reference: OrderReference
    ordered_on: str
    status: OrderStatus
    warehouse: str | None = None
    href: Annotated[str, Field(pattern=r"^/orders/SCP?-\d{6}-(?:\d{4}|[A-F0-9]{16})$")]
    items: Annotated[list[OrderCardItem], Field(max_length=20)]
    additional_product_count: Annotated[int, Field(ge=0)] = 0


class ProductSelection(TypedDict):
    tool: str
    products: list[dict]
    orders: NotRequired[list[dict]]


def reply_text(message: BaseMessage) -> str:
    if isinstance(message.content, str):
        return message.content
    return "".join(
        block.get("text", "") for block in message.content
        if isinstance(block, dict) and block.get("type") == "text" and isinstance(block.get("text"), str)
    )


def product_selection(message: ToolMessage, tool: str) -> ProductSelection | None:
    limit = PRODUCT_LIMITS.get(tool)
    if limit is None or not isinstance(message.content, str):
        return None
    try:
        payload = json.loads(message.content)
    except ValueError:
        return None
    if not isinstance(payload, dict) or not isinstance(payload.get("products"), list):
        return None
    products: dict[str, dict] = {}
    for item in payload["products"]:
        try:
            product = CatalogProduct.model_validate(item)
        except ValidationError:
            continue
        products[product.id] = CatalogService.result(product)
        if len(products) == limit:
            break
    return {"tool": tool, "products": list(products.values())} if products else None


def order_selection(message: ToolMessage, tool: str) -> ProductSelection | None:
    limit = ORDER_LIMITS.get(tool)
    if limit is None or not isinstance(message.content, str):
        return None
    try:
        payload = json.loads(message.content)
    except ValueError:
        return None
    rows = payload.get("orders") if isinstance(payload, dict) and "orders" in payload else [payload]
    orders = []
    for row in rows if isinstance(rows, list) else []:
        try:
            orders.append(OrderCard.model_validate(row).model_dump())
        except ValidationError:
            continue
        if len(orders) == limit:
            break
    return {"tool": tool, "products": [], "orders": orders} if orders else None


def assistant_message(message: AIMessage, selection: ProductSelection | None) -> dict:
    text = reply_text(message).strip()
    products = selection["products"] if selection else []
    orders = selection.get("orders", []) if selection else []
    fallback = "Here are the products I found." if products else "Here are your orders."
    if (products or orders) and TABLE_SEPARATOR.search(text):
        before_table = text[:text.index("|")].strip()
        text = before_table if before_table and len(before_table) <= 160 else fallback
    if (products or orders) and not text:
        text = fallback
    return {"role": "assistant", "text": text, "products": products, "orders": orders}


def chat_messages(messages: list[BaseMessage]) -> list[dict]:
    """Rebuild each visible turn and its product or order cards from the saved tool results."""
    visible: list[dict] = []
    calls: dict[str, str] = {}
    selection: ProductSelection | None = None
    for message in messages:
        if isinstance(message, HumanMessage):
            calls, selection = {}, None
            visible.append({"role": "customer", "text": reply_text(message)})
        elif isinstance(message, AIMessage) and message.tool_calls:
            calls.update({call["id"]: call["name"] for call in message.tool_calls if call["id"]})
        elif isinstance(message, ToolMessage):
            tool = calls.get(message.tool_call_id, "")
            found = product_selection(message, tool) or order_selection(message, tool)
            if found and (not selection or selection["tool"] != "compare_products" or found["tool"] == "compare_products"):
                selection = found
        elif isinstance(message, AIMessage):
            presented = assistant_message(message, selection)
            if presented["text"] or presented["products"] or presented["orders"]:
                visible.append(presented)
            calls, selection = {}, None
    return visible


def latest_answer(messages: list[BaseMessage]) -> dict:
    """Present the final answer using only the current turn's tool results."""
    start = next((index for index in reversed(range(len(messages))) if isinstance(messages[index], HumanMessage)), 0)
    visible = chat_messages(messages[start:])
    return visible[-1] if visible and visible[-1]["role"] == "assistant" else {}

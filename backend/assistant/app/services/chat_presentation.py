import json
import re
from typing import TypedDict

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage
from pydantic import ValidationError

from app.services.catalog import SEARCH_PRODUCT_LIMIT, CatalogProduct, CatalogService

PRODUCT_LIMITS = {"search_products": SEARCH_PRODUCT_LIMIT, "get_product": 1, "compare_products": 4, "list_favorites": 8}
TABLE_SEPARATOR = re.compile(r"\|[ \t]*:?-{3,}")


class ProductSelection(TypedDict):
    tool: str
    products: list[dict]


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


def assistant_message(message: AIMessage, selection: ProductSelection | None) -> dict:
    text = reply_text(message).strip()
    products = selection["products"] if selection else []
    if products and TABLE_SEPARATOR.search(text):
        before_table = text[:text.index("|")].strip()
        text = before_table if before_table and len(before_table) <= 160 else "Here are the products I found."
    if products and not text:
        text = "Here are the products I found."
    return {"role": "assistant", "text": text, "products": products}


def chat_messages(messages: list[BaseMessage]) -> list[dict]:
    """Rebuild each visible turn and its product cards from the saved tool results."""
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
            found = product_selection(message, calls.get(message.tool_call_id, ""))
            if found and (not selection or selection["tool"] != "compare_products" or found["tool"] == "compare_products"):
                selection = found
        elif isinstance(message, AIMessage):
            presented = assistant_message(message, selection)
            if presented["text"] or presented["products"]:
                visible.append(presented)
            calls, selection = {}, None
    return visible


def latest_answer(messages: list[BaseMessage]) -> dict:
    """Present the final answer using only the current turn's tool results."""
    start = next((index for index in reversed(range(len(messages))) if isinstance(messages[index], HumanMessage)), 0)
    visible = chat_messages(messages[start:])
    return visible[-1] if visible and visible[-1]["role"] == "assistant" else {}

from re import IGNORECASE, fullmatch, search
from typing import Literal

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, ToolMessage

from app.agent.catalog_selection import REFERENCES
from app.agent.intents import is_approval_reply, order_target
from app.services.cart import CartSnapshot
from app.services.catalog import product_words
from app.services.chat_presentation import reply_text

CART_CHECKOUT = (
    r"(?:(?:yes|yeah|yep|ok(?:ay)?|sure)[,.!]?\s+)?(?:please\s+|can you\s+|could you\s+)?"
    r"(?:check ?out(?: (?:my|the|this) cart)?|"
    r"(?:place|submit|complete|finish|confirm) (?:(?:an?|my|the|this) )?order(?: for (?:my|the|this) cart)?|"
    r"(?:buy|purchase|order) (?:everything(?: in (?:my|the|this) cart)?|(?:my|the|this) cart))"
    r"(?:\s+please)?[.?!]*"
)
CART_ITEM = r"(?:the )?(?:one|item|product|one item) in (?:my|the|this) cart"
CART_TOPIC_TOOLS = {"view_cart", "add_to_cart", "remove_from_cart", "set_cart_quantity"}
CATALOG_TOPIC_TOOLS = {"search_products", "get_product", "compare_products", "list_favorites"}


def cart_is_current_topic(history: list[BaseMessage]) -> bool:
    """Use verified cart activity to distinguish a cart reference from a catalog reference."""
    calls = {
        call["id"]: call["name"]
        for message in history if isinstance(message, AIMessage) for call in message.tool_calls
    }
    for message in reversed(history):
        if isinstance(message, ToolMessage):
            name = calls.get(message.tool_call_id)
            if name in CART_TOPIC_TOOLS | CATALOG_TOPIC_TOOLS:
                return name in CART_TOPIC_TOOLS
    return False


def cart_checkout(
    messages: list[BaseMessage], cart: CartSnapshot | None,
) -> Literal["review", "choose-item"] | None:
    """Resolve clear checkout language without a model call."""
    if not messages or not isinstance(messages[-1], HumanMessage):
        return None
    current = reply_text(messages[-1]).strip()
    if fullmatch(CART_CHECKOUT, current, IGNORECASE):
        return "review"
    history = messages[-40:-1]
    previous = next((reply_text(m).strip() for m in reversed(history) if isinstance(m, HumanMessage)), "")
    clarification = bool(fullmatch(CART_ITEM, product_words(current)) and order_target(previous))
    target = product_words(order_target(current) or "")
    reference = target in REFERENCES and cart_is_current_topic(history)
    if clarification or reference:
        return "choose-item" if cart and len(cart.lines) > 1 else "review"

    if is_approval_reply(current) and (
        fullmatch(CART_ITEM, product_words(previous))
        or (product_words(order_target(previous) or "") in REFERENCES and cart_is_current_topic(history))
    ):
        offer = next((reply_text(m) for m in reversed(history) if isinstance(m, AIMessage) and m.content), "")
        if "?" in offer and search(r"\b(?:place|submit)\b.*\border\b|\bcheck ?out\b", offer, IGNORECASE):
            return "choose-item" if cart and len(cart.lines) > 1 else "review"
    return None

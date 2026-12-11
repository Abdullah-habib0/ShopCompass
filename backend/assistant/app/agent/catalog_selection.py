from re import search

from langchain_core.messages import BaseMessage, HumanMessage

from app.agent.intents import PURCHASE_CLAUSE, allows_write, order_target
from app.services.catalog import matching_product, product_words
from app.services.chat_presentation import chat_messages, reply_text

REFERENCES = {"it", "this", "that", "this one", "that one"}
POSITIONS = {"first": 0, "second": 1, "third": 2, "fourth": 3}


def selected_cart_product(messages: list[BaseMessage]) -> str | None:
    """Resolve a direct purchase request against verified product cards in the conversation."""
    if not messages or not isinstance(messages[-1], HumanMessage):
        return None
    message = reply_text(messages[-1]).strip().lower()
    purchase = search(PURCHASE_CLAUSE, message)
    if not purchase or not allows_write("add_to_cart", message):
        return None
    visible = chat_messages(messages[:-1])
    if not visible:
        return None
    selection = product_words(message[purchase.end():])
    recent_cards = visible[-1].get("products", [])
    reference = selection in REFERENCES
    if reference:
        selection = product_words(message[:purchase.start()]).removesuffix(" this one").removesuffix(" that one")
        if not selection:
            return recent_cards[0]["id"] if len(recent_cards) == 1 else None
    position = POSITIONS.get(selection.removeprefix("the ").removesuffix(" one"))
    if position is not None:
        return recent_cards[position]["id"] if position < len(recent_cards) else None
    latest_cards = next((turn["products"] for turn in reversed(visible) if turn.get("products")), [])
    product = matching_product(selection, latest_cards)
    return product["id"] if product else None


def catalog_order_query(messages: list[BaseMessage]) -> str | None:
    """Resolve references in an explicit order request before calling the catalog."""
    if not messages or not isinstance(messages[-1], HumanMessage):
        return None
    target = order_target(reply_text(messages[-1]))
    if not target:
        return None
    visible = chat_messages(messages[:-1])
    cards = next((turn["products"] for turn in reversed(visible) if turn.get("products")), [])
    selection = product_words(target)
    if selection in REFERENCES or selection.startswith(("this ", "that ")):
        reference = selection.split(" ", 1)[-1] if selection not in REFERENCES else ""
        if reference in ("", "item", "product", "one"):
            return cards[0]["id"] if len(cards) == 1 else ""
        matches = [card for card in cards if f" {reference} " in f" {product_words(card['name'])} "]
        if len(matches) == 1:
            return matches[0]["id"]
        target = reference
    position = POSITIONS.get(selection.removeprefix("the ").removesuffix(" one"))
    if position is not None:
        return cards[position]["id"] if position < len(cards) else ""
    match = matching_product(target, cards)
    return match["id"] if match else target[:200]

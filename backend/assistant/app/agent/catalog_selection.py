from re import findall, search

from langchain_core.messages import BaseMessage, HumanMessage

from app.agent.intents import PURCHASE_CLAUSE, allows_write
from app.services.chat_presentation import chat_messages, reply_text

REFERENCES = {"it", "this", "that", "this one", "that one"}
POSITIONS = {"first": 0, "second": 1, "third": 2, "fourth": 3}


def words(value: str) -> str:
    return " ".join(findall(r"\w+", value.casefold()))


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
    selection = words(message[purchase.end():])
    recent_cards = visible[-1].get("products", [])
    reference = selection in REFERENCES
    if reference:
        selection = words(message[:purchase.start()]).removesuffix(" this one").removesuffix(" that one")
        if not selection:
            return recent_cards[0]["id"] if len(recent_cards) == 1 else None
    position = POSITIONS.get(selection.removeprefix("the ").removesuffix(" one"))
    if position is not None:
        return recent_cards[position]["id"] if position < len(recent_cards) else None
    latest_cards = next((turn["products"] for turn in reversed(visible) if turn.get("products")), [])
    matches = [p["id"] for p in latest_cards if selection in (words(p["name"]), words(p["id"]))]
    if not matches and " " in selection:
        matches = [p["id"] for p in latest_cards if words(p["name"]).startswith(selection + " ")]
    return matches[0] if len(matches) == 1 else None

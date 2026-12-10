import json
from datetime import UTC, datetime

from langchain_core.messages import AIMessage, ToolMessage
from langgraph.types import interrupt

from app.services.cart import CartSnapshot

CART_REPLIES = {
    "applied": "Your cart was updated.",
    "stale": "Your cart changed before I could update it. Ask me to try again.",
    "rejected": "I couldn’t update your cart. You can review it in the storefront.",
    "expired": "I couldn’t confirm the cart update. Check your cart before trying again.",
}


def pause_cart(state: dict) -> dict:
    pending = state["pending_cart"]
    result = interrupt(pending["directive"])
    reply = CART_REPLIES[result["status"]]
    directive = pending["directive"]
    if result["status"] == "applied" and directive["operation"] == "add":
        product_name = directive["line"]["name"]
        reply = f"Added {product_name} to your cart."
    reply = result.get("reply", reply)
    messages = []
    if "message_id" in pending:
        messages.append(ToolMessage(id=pending["message_id"], tool_call_id=pending["tool_call_id"],
                                    content=json.dumps({"status": result["status"], "message": reply})))
    messages.append(AIMessage(content=reply))
    proposal = result.get("proposal")
    return {
        "pending_cart": None,
        "cart_receipt": {"id": directive["id"], "reply": reply, "proposal_id": proposal["id"] if proposal else None},
        "pending_proposal": {"proposal": proposal} if proposal else None,
        "messages": messages,
    }


def cart_expired(directive: dict) -> bool:
    return datetime.fromisoformat(directive["expires_at"]) <= datetime.now(UTC)


def matches_change(directive: dict, cart: CartSnapshot) -> bool:
    if not cart.revision or str(cart.revision) == directive["revision"]:
        return False
    target = directive["product_id"]
    line = next((line for line in cart.lines if line.id == target), None)
    expected = directive["line"]
    if directive["operation"] == "remove":
        return line is None
    return bool(line and line.quantity == expected["quantity"] and line.option == expected["option"])

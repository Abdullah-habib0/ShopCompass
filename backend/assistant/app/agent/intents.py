from re import IGNORECASE, fullmatch, search

# An explicit request to order the whole cart. It never also counts as adding a product.
CHECKOUT = r"\b(?:place|submit|complete|finish|confirm)\b.*\border\b|\bcheck ?out\b"
BUY_CART = r"\b(?:buy|purchase|order)\b.*\b(?:cart|everything)\b"
ORDER = CHECKOUT + "|" + BUY_CART
# The cart named as where a product should go ("buy the speaker, add it to my cart") is an add.
ADD_TO_CART = r"\b(?:add|put)\b.*\b(?:to|in|into)\s+(?:my|the|your)\s+cart\b"
# "Buy this" can mean the cart just shown or the product just shown; the model picks the tool.
BUY_THIS = r"\b(?:buy|purchase|order)\s+(?:it|this|that|these|those|them|all)\b"
PURCHASE_CLAUSE = (
    r"(?:^|[.!?]\s*)(?:(?:ok(?:ay)?|yes|so|great|cool)[,.!]?\s+)?"
    r"(?:please\s+|i want to\s+|i wanna\s+|i would like to\s+|i['’]d like to\s+)?"
    r"(?:buy|purchase)\s+"
)
WRITE_REQUESTS = {
    "propose_order": ORDER + "|" + BUY_THIS,
    "propose_parcel": r"\b(?:consolidate|pack)\b|\bcreate\b.*\bparcel\b",
    "add_to_cart": r"\b(?:add|put)\b.*\bcart\b|" + PURCHASE_CLAUSE + r"\w",
    "remove_from_cart": r"\b(?:remove|delete|take)\b.*\bcart\b",
    "set_cart_quantity": r"\b(?:change|set|update|increase|decrease)\b.*\b(?:cart|quantity)\b",
    "save_favorite": r"\b(?:save|favou?rite|wishlist)\b|\badd\b.*\b(?:favou?rites|wishlist)\b",
    "remove_favorite": r"\b(?:unsave|unfavou?rite)\b|\b(?:remove|delete)\b.*\b(?:favou?rites|wishlist)\b",
}
NEGATED = r"\b(?:do not|don['’]t|never|without|should i|how (?:do|can) i)\b"

# A short "yes" may answer the assistant's own offer to prepare an order or parcel. Those
# actions only prepare a summary; the customer still approves it with the on-screen button.
# Cart changes apply without a button, so they keep needing an explicit request.
FILLER = r"(?:please|go ahead|do it|place it|submit it|confirm|thanks|thank you|sure|yes)"
AFFIRMATION = (
    r"^(?:yes|yeah|yep|yup|sure|ok|okay|go ahead|do it|please do|confirm|sounds good)"
    rf"(?:[\s,.!]+{FILLER})*[\s,.!]*$"
)
OFFERS = {"propose_order": r"\b(?:order|check ?out|purchase)\b", "propose_parcel": r"\bparcel\b"}


def is_approval_reply(message: str) -> bool:
    return bool(fullmatch(AFFIRMATION, message.strip().lower()))


def is_review_cancellation(message: str) -> bool:
    return bool(fullmatch(
        r"(?:please\s+)?(?:cancel(?: (?:it|this|the review|this review))?|never mind|nevermind)[.!]*",
        message.strip().lower(),
    ))


def order_target(message: str) -> str | None:
    """Distinguish an order for a named item from checkout of the whole cart."""
    if search(NEGATED, message.lower()):
        return None
    match = search(
        r"^(?:(?:yes|yeah|yep|ok(?:ay)?|sure)[,.!]?\s+)?"
        r"(?:(?:please|can you|could you|i (?:want to|want you to)|i['’]d like to)\s+)?"
        r"(?:place|submit)\s+(?:(?:an?|the)\s+)?order\s+for\s*:?\s*(.+)",
        message.strip(), IGNORECASE,
    )
    target = match[1].strip(" .?!") if match else ""
    if search(r"\b(?:my|the|this) cart\b|^everything\b", target.lower()):
        return None
    return target or None


def allows_write(tool: str, latest_customer_message: str, previous_reply: str = "") -> bool:
    if tool == "propose_catalog_order":
        return bool(order_target(latest_customer_message))
    if tool == "propose_order" and order_target(latest_customer_message):
        return False
    pattern = WRITE_REQUESTS.get(tool)
    if pattern is None:
        return True
    question = latest_customer_message.strip().lower()
    adds_to_cart = bool(search(ADD_TO_CART, question)) and not search(CHECKOUT, question)
    if tool == "add_to_cart" and search(ORDER, question) and not adds_to_cart:
        return False
    if tool == "propose_order" and adds_to_cart:
        return False
    if search(NEGATED, question):
        return False
    if search(pattern, question):
        return True
    offer = OFFERS.get(tool)
    return bool(offer and is_approval_reply(question) and search(offer, previous_reply.lower()))

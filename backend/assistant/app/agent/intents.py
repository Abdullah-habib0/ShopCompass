from re import search

WRITE_REQUESTS = {
    "propose_order": r"\b(?:place|submit)\b.*\border\b|\b(?:checkout|check out)\b|\b(?:buy|purchase)\b.*\bcart\b",
    "propose_parcel": r"\b(?:consolidate|pack)\b|\bcreate\b.*\bparcel\b",
    "add_to_cart": (
        r"\b(?:add|put)\b.*\bcart\b"
        r"|^(?:please\s+|i want to\s+|i would like to\s+|i['’]d like to\s+)?(?:buy|purchase)\s+\w"
    ),
    "remove_from_cart": r"\b(?:remove|delete|take)\b.*\bcart\b",
    "set_cart_quantity": r"\b(?:change|set|update|increase|decrease)\b.*\b(?:cart|quantity)\b",
    "save_favorite": r"\b(?:save|favou?rite|wishlist)\b|\badd\b.*\b(?:favou?rites|wishlist)\b",
    "remove_favorite": r"\b(?:unsave|unfavou?rite)\b|\b(?:remove|delete)\b.*\b(?:favou?rites|wishlist)\b",
}
NEGATED = r"\b(?:do not|don['’]t|never|without|should i|how (?:do|can) i)\b"


def allows_write(tool: str, latest_customer_message: str) -> bool:
    pattern = WRITE_REQUESTS.get(tool)
    if pattern is None:
        return True
    question = latest_customer_message.strip().lower()
    if tool == "add_to_cart" and search(WRITE_REQUESTS["propose_order"], question):
        return False
    return not search(NEGATED, question) and bool(search(pattern, question))

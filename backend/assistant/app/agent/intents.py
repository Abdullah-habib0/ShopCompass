from re import search

WRITE_REQUESTS = {
    "save_favorite": r"\b(?:save|favou?rite|wishlist)\b|\badd\b.*\b(?:favou?rites|wishlist)\b",
    "remove_favorite": r"\b(?:unsave|unfavou?rite)\b|\b(?:remove|delete)\b.*\b(?:favou?rites|wishlist)\b",
}
NEGATED = r"\b(?:do not|don['’]t|never|without|should i|how (?:do|can) i)\b"


def allows_write(tool: str, latest_customer_message: str) -> bool:
    pattern = WRITE_REQUESTS.get(tool)
    if pattern is None:
        return True
    question = latest_customer_message.lower()
    return not search(NEGATED, question) and bool(search(pattern, question))

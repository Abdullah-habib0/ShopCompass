import json
from collections.abc import AsyncIterator
from contextlib import aclosing

from app.api.v1.errors import chat_error, log_chat_error
from app.api.v1.schemas import ChatRequest, ChatResponse
from app.repositories.conversations import Identity
from app.services.chat import ChatService, UsageLimitExceeded

STREAM_MEDIA_TYPE = "application/x-ndjson"


async def stream_chat(service: ChatService, identity: Identity, request: ChatRequest) -> AsyncIterator[str]:
    try:
        async with aclosing(service.turn(
            identity, request.message, request.thread_id, request.cart, streaming=True,
        )) as events:
            async for event in events:
                if event["type"] == "result":
                    event = {"type": "result", "data": ChatResponse.model_validate(event["data"]).model_dump(mode="json")}
                yield json.dumps(event, ensure_ascii=False) + "\n"
    except Exception as error:  # noqa: BLE001 - headers may already be sent
        status, detail = chat_error(error)
        log_chat_error(error, status, "ndjson")
        event = {"type": "error", "status": status, "detail": detail}
        if isinstance(error, UsageLimitExceeded):
            event["retry_after"] = error.retry_after
        yield json.dumps(event) + "\n"

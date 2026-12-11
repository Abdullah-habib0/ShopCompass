import re
from hmac import compare_digest
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.responses import StreamingResponse

from app.api.v1.chat_stream import STREAM_MEDIA_TYPE, stream_chat
from app.api.v1.schemas import (
    CartAcknowledgement,
    ChatHistory,
    ChatRequest,
    ChatResponse,
    ConfirmationResponse,
    ConfirmRequest,
    ProposalRequest,
    ThreadRequest,
)
from app.repositories.conversations import Identity

router = APIRouter(prefix="/api/v1")
NETWORK = re.compile(r"[a-f0-9]{64}")


async def resolve_identity(
    request: Request,
    bridge: Annotated[str, Header(alias="X-ShopCompass-Bridge")] = "",
    authorization: Annotated[str, Header()] = "",
    guest: Annotated[str, Header(alias="X-ShopCompass-Guest")] = "",
    network: Annotated[str, Header(alias="X-ShopCompass-Network")] = "",
) -> Identity:
    expected = request.app.state.bridge_key
    if not compare_digest(bridge.encode(), expected.encode()):
        raise HTTPException(401, "Assistant session unavailable.")
    if authorization.startswith("Bearer "):
        token = authorization[7:]
        customer = await request.app.state.store.customer_id(token)
        return Identity("customer", customer, token)
    if authorization or not NETWORK.fullmatch(network):
        raise HTTPException(401, "Assistant session unavailable.")
    try:
        return Identity("guest", UUID(guest), guest_network=network)
    except ValueError:
        raise HTTPException(401, "Assistant session unavailable.") from None


@router.post("/chat", response_model=ChatResponse)
async def chat(body: ChatRequest, request: Request, identity: Annotated[Identity, Depends(resolve_identity)]):
    service = request.app.state.chat
    if request.headers.get("accept") == STREAM_MEDIA_TYPE:
        return StreamingResponse(
            stream_chat(service, identity, body), media_type=STREAM_MEDIA_TYPE,
            headers={"Cache-Control": "private, no-store, no-transform"},
        )
    return await service.reply(identity, body.message, body.thread_id, body.cart)


@router.post("/chat/history", response_model=ChatHistory)
async def history(
    body: ThreadRequest, request: Request, identity: Annotated[Identity, Depends(resolve_identity)]
):
    return await request.app.state.chat.history(identity, body.thread_id)


@router.post("/chat/cart-ack", response_model=ChatResponse)
async def cart_acknowledgement(
    body: CartAcknowledgement, request: Request, identity: Annotated[Identity, Depends(resolve_identity)]
):
    return await request.app.state.chat.cart_ack(identity, body.thread_id, body.command_id, body.status, body.cart)


@router.post("/chat/confirm", response_model=ConfirmationResponse)
async def confirm(
    body: ConfirmRequest, request: Request, identity: Annotated[Identity, Depends(resolve_identity)]
):
    return await request.app.state.confirmations.confirm(identity, body.thread_id, body.proposal_id, body.cart_revision)


@router.post("/chat/cancel-review", response_model=ChatResponse)
async def cancel_review(
    body: ProposalRequest, request: Request, identity: Annotated[Identity, Depends(resolve_identity)],
):
    return await request.app.state.chat.cancel_review(identity, body.thread_id, body.proposal_id)


@router.delete("/chat", status_code=204)
async def delete_chat(
    body: ThreadRequest, request: Request, identity: Annotated[Identity, Depends(resolve_identity)]
) -> Response:
    await request.app.state.chat.delete(identity, body.thread_id)
    return Response(status_code=204)

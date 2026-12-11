from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.services.cart import CartSnapshot
from app.services.catalog import CatalogProduct
from app.services.chat_presentation import OrderCard


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    thread_id: UUID | None = None
    cart: CartSnapshot | None = None


class ThreadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    thread_id: UUID


class ProposalRequest(ThreadRequest):
    proposal_id: UUID


class ConfirmRequest(ProposalRequest):
    cart_revision: UUID | None = None


class CartAcknowledgement(ThreadRequest):
    command_id: UUID
    status: Literal['applied', 'stale', 'rejected']
    cart: CartSnapshot


class ChatProduct(CatalogProduct):
    currency: Literal["USD"]
    href: Annotated[str, Field(pattern=r"^/products/[a-z0-9]+(?:-[a-z0-9]+)*$")]


class Message(BaseModel):
    role: Literal["customer", "assistant"]
    text: str
    products: list[ChatProduct] = Field(default_factory=list)
    orders: list[OrderCard] = Field(default_factory=list)


class ChatHistory(BaseModel):
    messages: list[Message]
    cart_command: dict | None = None
    proposal: dict | None = None


class ConfirmationResponse(BaseModel):
    thread_id: UUID
    reply: str
    href: str | None = None
    cleared_cart_revision: UUID | None = None


class ChatResponse(BaseModel):
    thread_id: UUID
    reply: str
    products: list[ChatProduct] = Field(default_factory=list)
    orders: list[OrderCard] = Field(default_factory=list)
    cart_command: dict | None = None
    proposal: dict | None = None

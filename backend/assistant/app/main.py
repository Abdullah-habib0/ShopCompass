from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from groq import APIError
from langchain_groq import ChatGroq
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg import Error as DatabaseError
from psycopg_pool import PoolTimeout

from app.agent.graph import BudgetExceeded, register_graph
from app.api.v1.routes import router
from app.clients.supabase import SessionInvalid, StoreUnavailable, Supabase
from app.config import Settings, assistant_docs_enabled, load_settings
from app.repositories.catalog import CatalogRepository
from app.repositories.conversations import Conversations, ThreadBusy, ThreadUnavailable
from app.repositories.database import make_pool
from app.repositories.favorites import FavoritesRepository
from app.repositories.fulfillment import FulfillmentRepository
from app.repositories.orders import OrdersRepository
from app.repositories.proposals import Proposals
from app.services.cart import CartService
from app.services.catalog import CatalogService
from app.services.chat import ChatService
from app.services.confirmation import ConfirmationService
from app.services.favorites import FavoritesService
from app.services.fulfillment import FulfillmentService
from app.services.orders import OrdersService
from app.tools.cart import cart_tools
from app.tools.catalog import catalog_tools
from app.tools.favorites import favorite_tools
from app.tools.fulfillment import fulfillment_tools
from app.tools.orders import order_tools

ERRORS = {
    RequestValidationError: (422, "Check your message and try again."),
    SessionInvalid: (401, "Sign in again to continue."),
    ThreadUnavailable: (404, "This conversation is unavailable."),
    ThreadBusy: (409, "This conversation is already processing a request."),
    BudgetExceeded: (429, "The assistant has reached its usage limit. Try again later."),
    TimeoutError: (503, "The assistant timed out. Please try again."),
    APIError: (503, "The assistant is temporarily unavailable. Please try again."),
    StoreUnavailable: (503, "ShopCompass data is temporarily unavailable."),
    DatabaseError: (503, "The assistant is temporarily unavailable. Please try again."),
    PoolTimeout: (503, "The assistant is temporarily unavailable. Please try again."),
}


async def safe_error(_: Request, error: Exception) -> JSONResponse:
    status, message = next(value for kind, value in ERRORS.items() if isinstance(error, kind))
    return JSONResponse({"detail": message}, status_code=status)


def create_app(settings: Settings | None = None, *, model=None, http_transport=None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        config = settings or load_settings()
        database_url = config.database_url.get_secret_value()
        async with (
            make_pool(database_url) as pool,
            make_pool(database_url, max_size=4) as locks,
            httpx.AsyncClient(timeout=5, transport=http_transport) as http,
        ):
            store = Supabase(http, config.supabase_url, config.supabase_key.get_secret_value())
            app.state.store = store
            app.state.bridge_key = config.bridge_key.get_secret_value()
            groq = model or ChatGroq(
                model=config.groq_model, api_key=config.groq_key, timeout=12, max_retries=0, max_tokens=700,
            )
            catalog = CatalogService(CatalogRepository(store))
            orders = OrdersService(OrdersRepository(store))
            favorites = FavoritesService(FavoritesRepository(store), catalog)
            fulfillment = FulfillmentService(FulfillmentRepository(store), catalog, orders)
            tools = (
                catalog_tools(catalog) + order_tools(orders) + favorite_tools(favorites)
                + cart_tools(CartService(catalog)) + fulfillment_tools(fulfillment)
            )
            graph = register_graph(groq, tools, AsyncPostgresSaver(pool))
            conversations, proposals = Conversations(locks, pool), Proposals(pool)
            app.state.chat = ChatService(
                graph, conversations, proposals, deadline=config.turn_seconds, daily_tokens=config.daily_tokens,
            )
            app.state.confirmations = ConfirmationService(graph, conversations, proposals, fulfillment)
            yield

    docs_url = "/docs" if assistant_docs_enabled() else None
    app = FastAPI(title="ShopCompass Assistant", lifespan=lifespan, docs_url=docs_url, redoc_url=None)
    app.include_router(router)
    for kind in ERRORS:
        app.add_exception_handler(kind, safe_error)
    return app


app = create_app()

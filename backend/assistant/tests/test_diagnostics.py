import asyncio
import logging
from time import monotonic

import httpx
import pytest
from pydantic import BaseModel

from app.agent.graph import TurnContext, run_tool
from app.api.v1.errors import log_chat_error
from app.clients.supabase import StoreUnavailable, Supabase
from app.diagnostics import error_cause, error_origin

PRIVATE = "private customer text"


def raise_private():
    raise KeyError(PRIVATE)


def test_error_origin_ignores_frames_outside_assistant_code():
    with pytest.raises(KeyError) as caught:
        raise_private()
    assert error_origin(caught.value) is None


def test_error_origin_points_into_assistant_code():
    def handler(_request):
        raise httpx.ConnectError(PRIVATE)

    store = Supabase(httpx.AsyncClient(transport=httpx.MockTransport(handler)), "https://store.example", "key")
    with pytest.raises(StoreUnavailable) as caught:
        asyncio.run(store.query("products", {"search": PRIVATE}))
    assert error_origin(caught.value).startswith("clients/supabase.py:")
    assert error_cause(caught.value) == "ConnectError"


def test_supabase_failure_logs_status_and_path_but_not_query(caplog):
    caplog.set_level(logging.WARNING, "shopcompass")
    store = Supabase(httpx.AsyncClient(transport=httpx.MockTransport(
        lambda request: httpx.Response(500, json={"message": PRIVATE}),
    )), "https://store.example", "secret-key")
    with pytest.raises(StoreUnavailable):
        asyncio.run(store.query("products", {"search": PRIVATE}, token="customer-token"))
    assert "method=GET path=rest/v1/products error_type=HTTPStatusError status=500" in caplog.text
    for private in (PRIVATE, "secret-key", "customer-token"):
        assert private not in caplog.text


def test_unexpected_tool_failure_is_logged_without_its_message(caplog):
    caplog.set_level(logging.INFO, "shopcompass")

    class Args(BaseModel):
        query: str

    class BrokenTool:
        args_schema = Args

        async def ainvoke(self, _args):
            raise RuntimeError(PRIVATE)

    async def reserve(_tokens):
        return None

    context = TurnContext(reserve_tokens=reserve, deadline=monotonic() + 10)
    reply = asyncio.run(run_tool(
        {"name": "lookup", "args": {"query": "x"}}, {"lookup": BrokenTool()}, context, "find x",
    ))
    assert reply == '{"error":"This lookup could not be completed."}'
    failure = next(record for record in caplog.records if record.levelno == logging.ERROR)
    assert "tool=lookup error_type=RuntimeError" in failure.getMessage()
    assert "outcome=failed error_type=RuntimeError" in caplog.text
    assert PRIVATE not in caplog.text


def test_unexpected_chat_error_is_flagged(caplog):
    try:
        raise_private()
    except KeyError as error:
        log_chat_error(error, 503, "ndjson")
    record = caplog.records[-1]
    assert record.levelno == logging.ERROR
    assert "error_type=KeyError status=503" in record.getMessage()
    assert "unexpected=True" in record.getMessage()
    assert PRIVATE not in caplog.text


def test_client_errors_are_logged_at_info(caplog):
    caplog.set_level(logging.INFO, "shopcompass")
    from app.repositories.conversations import ThreadBusy

    log_chat_error(ThreadBusy(), 409, "json")
    assert "Assistant request rejected: transport=json error_type=ThreadBusy status=409" in caplog.text

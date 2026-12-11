import asyncio

import httpx
import pytest

from app.clients.supabase import StoreRejected, StoreUnavailable, Supabase


def store(response: httpx.Response) -> Supabase:
    return Supabase(httpx.AsyncClient(transport=httpx.MockTransport(lambda _request: response)),
                    "https://store.example", "key")


# PostgREST answers 55000 (object not in prerequisite state) and P0002 (no_data_found) with HTTP 500,
# and 22023 (invalid_parameter_value) with HTTP 400. Each is a business rejection, not an outage.
@pytest.mark.parametrize(("status", "code"), [(500, "55000"), (500, "P0002"), (400, "22023"), (409, "55000")])
def test_database_rejections_are_recognised_whatever_the_http_status(status, code):
    with pytest.raises(StoreRejected):
        asyncio.run(store(httpx.Response(status, json={"code": code})).rpc("place_demo_order", {}))


@pytest.mark.parametrize("response", [
    httpx.Response(500, json={"code": "XX000"}),
    httpx.Response(500, text="<html>gateway</html>"),
    httpx.Response(500, json=["not", "an", "object"]),
    httpx.Response(503, json={"message": "down"}),
])
def test_other_failures_stay_unavailable(response):
    with pytest.raises(StoreUnavailable):
        asyncio.run(store(response).rpc("place_demo_order", {}))

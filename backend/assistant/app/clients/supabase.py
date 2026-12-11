from uuid import UUID

import httpx

from app.diagnostics import logger


def log_store_failure(method: str, path: str, error: Exception) -> None:
    """Record why Supabase was unavailable without its URL query, headers or response body."""
    status = error.response.status_code if isinstance(error, httpx.HTTPStatusError) else None
    logger.warning("Supabase request failed: method=%s path=%s error_type=%s status=%s",
                   method, path, type(error).__name__, status)


# SQLSTATEs the ShopCompass RPCs raise to reject a transaction. PostgREST maps them to different HTTP
# statuses (55000 and P0002 become 500, 22023 becomes 400), so they are recognised by code alone.
REJECTION_CODES = {"55000", "P0002", "22023"}


def is_rejection(response: httpx.Response) -> bool:
    if not response.is_error:
        return False
    try:
        body = response.json()
    except ValueError:
        return False
    return isinstance(body, dict) and body.get("code") in REJECTION_CODES


class StoreUnavailable(Exception):
    """The data requested from ShopCompass could not be loaded."""


class StoreRejected(Exception):
    """ShopCompass rejected the requested transaction."""


class SessionInvalid(Exception):
    """The customer session could not be authenticated."""


class Supabase:
    def __init__(self, http: httpx.AsyncClient, url: str, key: str):
        self.http, self.url, self.key = http, url, key

    def headers(self, token: str | None) -> dict[str, str]:
        headers = {"apikey": self.key}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return headers

    async def customer_id(self, token: str) -> UUID:
        try:
            response = await self.http.get(f"{self.url}/auth/v1/user", headers=self.headers(token))
            if response.status_code in (401, 403):
                raise SessionInvalid()
            response.raise_for_status()
            return UUID(response.json()["id"])
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
            log_store_failure("GET", "auth/v1/user", error)
            raise StoreUnavailable() from error

    async def query(self, path: str, params: dict, token: str | None = None) -> list:
        return await self._request("GET", path, token, params=params)

    async def rpc(self, name: str, body: dict, token: str | None = None) -> object:
        return await self._request("POST", f"rpc/{name}", token, json=body)

    async def insert_if_missing(self, path: str, body: dict, token: str) -> None:
        await self._request("POST", path, token, json=body, prefer="resolution=ignore-duplicates,return=minimal")

    async def delete(self, path: str, params: dict, token: str) -> None:
        await self._request("DELETE", path, token, params=params)

    async def _request(self, method: str, path: str, token: str | None, **kwargs) -> object:
        try:
            headers = self.headers(token)
            if prefer := kwargs.pop("prefer", None):
                headers["Prefer"] = prefer
            response = await self.http.request(
                method, f"{self.url}/rest/v1/{path}", headers=headers, **kwargs
            )
            if is_rejection(response):
                raise StoreRejected()
            response.raise_for_status()
            return response.json() if response.content else None
        except (httpx.HTTPError, ValueError) as error:
            log_store_failure(method, f"rest/v1/{path}", error)
            raise StoreUnavailable() from error

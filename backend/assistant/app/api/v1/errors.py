from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from groq import APIError, APIStatusError, RateLimitError
from psycopg import Error as DatabaseError
from psycopg_pool import PoolTimeout

from app.clients.supabase import SessionInvalid, StoreUnavailable
from app.diagnostics import error_cause, error_origin, logger
from app.repositories.conversations import ThreadBusy, ThreadUnavailable
from app.services.chat import UsageLimitExceeded

UNAVAILABLE = (503, "The assistant is temporarily unavailable. Please try again.")
GROQ_ERROR_CODES = ("context_length_exceeded", "model_decommissioned", "model_not_found",
                    "rate_limit_exceeded", "tool_use_failed")
ERRORS = {
    RequestValidationError: (422, "Check your message and try again."),
    SessionInvalid: (401, "Sign in again to continue."),
    ThreadUnavailable: (404, "This conversation is unavailable."),
    ThreadBusy: (409, "This conversation is already processing a request."),
    UsageLimitExceeded: (429, "ShopCompass reached an assistant usage limit."),
    TimeoutError: (503, "The assistant timed out. Please try again."),
    StoreUnavailable: (503, "ShopCompass data is temporarily unavailable."),
    RateLimitError: (429, "The model provider reached its rate limit. Try again shortly."),
    APIError: UNAVAILABLE,
    DatabaseError: UNAVAILABLE,
    PoolTimeout: UNAVAILABLE,
}


def chat_error(error: Exception) -> tuple[int, str]:
    if isinstance(error, UsageLimitExceeded):
        return 429, str(error)
    return next((value for kind, value in ERRORS.items() if isinstance(error, kind)), UNAVAILABLE)


def log_chat_error(error: Exception, status: int, transport: str) -> None:
    """Log safe diagnostic fields for assistant failures across both transports."""
    if status < 500 and not isinstance(error, RateLimitError):
        logger.info("Assistant request rejected: transport=%s error_type=%s status=%d",
                    transport, type(error).__name__, status)
        return
    upstream_status = error.status_code if isinstance(error, APIStatusError) else None
    body = error.body if isinstance(error, APIStatusError) else None
    code = body.get("code") if isinstance(body, dict) else None
    expected = any(isinstance(error, kind) for kind in ERRORS)
    (logger.warning if expected else logger.error)(
        "Assistant request failed: transport=%s error_type=%s status=%d upstream_status=%s provider_code=%s"
        " cause=%s origin=%s unexpected=%s",
        transport, type(error).__name__, status, upstream_status, code if code in GROQ_ERROR_CODES else None,
        error_cause(error), error_origin(error), not expected,
    )


async def safe_error(_: Request, error: Exception) -> JSONResponse:
    status, message = chat_error(error)
    log_chat_error(error, status, "json")
    headers = {"Retry-After": str(error.retry_after)} if isinstance(error, UsageLimitExceeded) else None
    return JSONResponse({"detail": message}, status_code=status, headers=headers)

"""Privacy-safe failure diagnostics.

Exception messages can carry customer text or provider responses, so logs record only the
error type, its cause's type, and the code location that raised it.
"""
import logging
import traceback
from pathlib import Path

logger = logging.getLogger("shopcompass.assistant")
APP_ROOT = Path(__file__).resolve().parent


def configure_logging() -> None:
    """Show assistant diagnostics at INFO however the server is started (uvicorn CLI or app.run).

    Only the assistant's own loggers are raised to INFO: httpx logs full request URLs at INFO,
    and those carry customer search terms.
    """
    assistant = logging.getLogger("shopcompass")
    assistant.setLevel(logging.INFO)
    if not assistant.handlers and not logging.getLogger().handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
        assistant.addHandler(handler)


def error_cause(error: BaseException) -> str | None:
    """Type name of the exception this one was raised from, if any."""
    cause = error.__cause__ or (None if error.__suppress_context__ else error.__context__)
    return type(cause).__name__ if cause else None


def error_origin(error: BaseException) -> str | None:
    """Innermost assistant-code frame where an error was raised, as path:line:function."""
    for frame in reversed(traceback.extract_tb(error.__traceback__)):
        path = Path(frame.filename).resolve()
        if path.is_relative_to(APP_ROOT):
            return f"{path.relative_to(APP_ROOT).as_posix()}:{frame.lineno}:{frame.name}"
    return None

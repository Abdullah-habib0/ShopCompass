from os import environ
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, SecretStr

DEFAULT_DAILY_TOKENS = 1_500_000
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"


class Settings(BaseModel):
    database_url: SecretStr
    bridge_key: SecretStr
    groq_key: SecretStr
    supabase_url: str
    supabase_key: SecretStr
    groq_model: str = DEFAULT_GROQ_MODEL
    turn_seconds: Annotated[int, Field(ge=5, le=60)] = 30
    daily_tokens: Annotated[int, Field(ge=8000)] = DEFAULT_DAILY_TOKENS


def assistant_docs_enabled() -> bool:
    """Return whether the FastAPI Swagger UI was explicitly enabled."""
    return environ.get("ASSISTANT_ENABLE_DOCS") == "1"


def load_settings() -> Settings:
    try:
        settings = Settings(
            database_url=environ["ASSISTANT_DATABASE_URL"],
            bridge_key=environ["SHOPCOMPASS_ASSISTANT_BRIDGE_KEY"],
            groq_key=environ["GROQ_API_KEY"],
            supabase_url=environ["SUPABASE_URL"].rstrip("/"),
            supabase_key=environ["SUPABASE_PUBLISHABLE_KEY"],
            groq_model=environ.get("ASSISTANT_GROQ_MODEL") or DEFAULT_GROQ_MODEL,
            daily_tokens=int(environ.get("ASSISTANT_DAILY_TOKENS") or DEFAULT_DAILY_TOKENS),
        )
    except (KeyError, ValueError):
        raise RuntimeError("ShopCompass assistant settings are missing or invalid.") from None
    if len(settings.bridge_key.get_secret_value()) < 32 or not settings.groq_key.get_secret_value():
        raise RuntimeError("Assistant service credentials are missing or invalid.")
    target = urlsplit(settings.supabase_url)
    if target.scheme != "https" and target.hostname not in ("localhost", "127.0.0.1"):
        raise RuntimeError("The assistant requires an HTTPS Supabase URL.")
    return settings

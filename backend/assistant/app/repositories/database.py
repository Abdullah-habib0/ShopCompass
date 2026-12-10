from pathlib import Path

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg import AsyncConnection
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

SCHEMA = "shopcompass_assistant"
SERVICE_ROOT = Path(__file__).resolve().parents[2]


async def configure(connection: AsyncConnection) -> None:
    await connection.execute("set search_path to shopcompass_assistant, pg_catalog")


def resolve_certificate(url: str) -> str:
    """Resolve a relative sslrootcert from the service folder rather than the process's working directory.

    Hosts such as Vercel do not promise which directory a function starts in.
    """
    certificate = conninfo_to_dict(url).get("sslrootcert")
    if not certificate or certificate == "system" or Path(certificate).is_absolute():
        return url
    return make_conninfo(url, sslrootcert=str(SERVICE_ROOT / certificate))


def make_pool(url: str, *, max_size: int = 4) -> AsyncConnectionPool:
    url = resolve_certificate(url)
    options = conninfo_to_dict(url)
    host = options.get("host", "")
    if host not in ("localhost", "127.0.0.1", "::1") and options.get("sslmode") != "verify-full":
        raise RuntimeError("Hosted assistant database connections require sslmode=verify-full.")
    return AsyncConnectionPool(
        url, kwargs={"autocommit": True, "row_factory": dict_row, "connect_timeout": 5},
        configure=configure, min_size=0, max_size=max_size, timeout=5, open=False,
    )


async def setup_checkpoints(url: str) -> None:
    async with make_pool(url) as pool:
        await AsyncPostgresSaver(pool).setup()

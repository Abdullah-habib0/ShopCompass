from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg import AsyncConnection
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

SCHEMA = "shopcompass_assistant"


async def configure(connection: AsyncConnection) -> None:
    await connection.execute("set search_path to shopcompass_assistant, pg_catalog")


def make_pool(url: str, *, max_size: int = 4) -> AsyncConnectionPool:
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

from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from time import time
from uuid import UUID

from psycopg_pool import AsyncConnectionPool


class ThreadUnavailable(Exception):
    """The thread does not belong to the current session."""


class ThreadBusy(Exception):
    """The thread already has a request running."""


@dataclass(frozen=True)
class Identity:
    kind: str
    identifier: UUID
    token: str | None = field(default=None, repr=False)
    guest_network: str | None = None


class Conversations:
    def __init__(self, locks: AsyncConnectionPool, pool: AsyncConnectionPool):
        self.locks, self.pool = locks, pool

    @asynccontextmanager
    async def claim(self, thread: UUID, identity: Identity, *, create: bool = False):
        async with self.locks.connection() as conn:
            key = str(thread)
            lock_sql = "select pg_try_advisory_lock(hashtextextended(%s, 0)) as locked"
            result = await (await conn.execute(lock_sql, (key,))).fetchone()
            if not result["locked"]:
                raise ThreadBusy()
            try:
                if create:
                    await conn.execute(
                        "insert into conversations (id, owner_kind, owner_id) values (%s,%s,%s)",
                        (thread, identity.kind, identity.identifier),
                    )
                row = await (await conn.execute(
                    "select 1 from conversations where id=%s and owner_kind=%s and owner_id=%s",
                    (thread, identity.kind, identity.identifier),
                )).fetchone()
                if not row:
                    raise ThreadUnavailable()
                yield conn
            finally:
                try:
                    await conn.execute("select pg_advisory_unlock(hashtextextended(%s, 0))", (key,))
                except BaseException:
                    await conn.close()
                    raise

    async def consume(self, scope: str, seconds: int, amount: int, limit: int) -> int | None:
        """Reserve usage or return the seconds until the current window resets."""
        bucket = (int(time()) // seconds) * seconds
        if amount > limit:
            return bucket + seconds - int(time())
        async with self.pool.connection() as conn:
            row = await (await conn.execute(
                """insert into usage_windows as windows (scope_key, bucket, consumed) values (%s,%s,%s)
                   on conflict (scope_key, bucket) do update set consumed = windows.consumed + excluded.consumed
                   where windows.consumed + excluded.consumed <= %s returning consumed""",
                (scope, bucket, amount, limit),
            )).fetchone()
            await conn.execute("delete from usage_windows where bucket < %s", (int(time()) - 172800,))
        return None if row else max(1, bucket + seconds - int(time()))

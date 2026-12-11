from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from time import time
from uuid import UUID, uuid4

from psycopg import Error as DatabaseError
from psycopg_pool import AsyncConnectionPool, PoolTimeout

from app.diagnostics import logger

# Longer than any single request: chat turns are capped at 60 s (Settings.turn_seconds), and the
# other requests only resume the graph. A lease left by a crashed process frees itself after this.
LEASE_SECONDS = 120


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
    def __init__(self, pool: AsyncConnectionPool):
        self.pool = pool

    @asynccontextmanager
    async def claim(self, thread: UUID, identity: Identity, *, create: bool = False):
        """Hold the conversation's lease for one request without holding a database connection."""
        lease = uuid4()
        async with self.pool.connection() as conn:
            if create:
                await conn.execute(
                    "insert into conversations (id, owner_kind, owner_id) values (%s,%s,%s)",
                    (thread, identity.kind, identity.identifier),
                )
            claimed = await (await conn.execute(
                """update conversations
                   set lease_id = %s, lease_expires_at = now() + make_interval(secs => %s)
                   where id = %s and owner_kind = %s and owner_id = %s
                     and (lease_expires_at is null or lease_expires_at <= now())
                   returning id""",
                (lease, LEASE_SECONDS, thread, identity.kind, identity.identifier),
            )).fetchone()
            if not claimed:
                owned = await (await conn.execute(
                    "select 1 from conversations where id=%s and owner_kind=%s and owner_id=%s",
                    (thread, identity.kind, identity.identifier),
                )).fetchone()
                raise ThreadBusy() if owned else ThreadUnavailable()
        try:
            yield
        finally:
            await self.release(thread, lease)

    async def release(self, thread: UUID, lease: UUID) -> None:
        try:
            async with self.pool.connection() as conn:
                await conn.execute(
                    "update conversations set lease_id = null, lease_expires_at = null where id=%s and lease_id=%s",
                    (thread, lease),
                )
        except (DatabaseError, PoolTimeout) as error:
            # The lease expires by itself; a failed release must not replace the request's own outcome.
            logger.warning("Conversation lease release failed: error_type=%s", type(error).__name__)

    async def delete(self, thread: UUID) -> None:
        async with self.pool.connection() as conn:
            await conn.execute("delete from conversations where id=%s", (thread,))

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

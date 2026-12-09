from uuid import UUID

from psycopg.types.json import Jsonb
from psycopg_pool import AsyncConnectionPool


class Proposals:
    def __init__(self, pool: AsyncConnectionPool):
        self.pool = pool

    async def record(self, thread: UUID, customer: UUID, proposal: dict) -> None:
        async with self.pool.connection() as connection:
            await connection.execute(
                """insert into proposals (id, thread_id, customer_id, idempotency_key, kind, payload, expires_at)
                   values (%s,%s,%s,%s,%s,%s,%s) on conflict (id) do nothing""",
                (proposal["id"], thread, customer, proposal["idempotency_key"],
                 proposal["kind"], Jsonb(proposal["payload"]), proposal["expires_at"]),
            )

    async def get(self, thread: UUID, customer: UUID, proposal: UUID) -> dict | None:
        async with self.pool.connection() as connection:
            return await (await connection.execute(
                """select state, kind, payload, idempotency_key, result from proposals
                   where id=%s and thread_id=%s and customer_id=%s""", (proposal, thread, customer),
            )).fetchone()

    async def claim(self, thread: UUID, customer: UUID, proposal: UUID) -> bool:
        async with self.pool.connection() as connection:
            result = await (await connection.execute(
                """update proposals set state='executing'
                   where id=%s and thread_id=%s and customer_id=%s and state='pending'
                     and expires_at > now() returning id""", (proposal, thread, customer),
            )).fetchone()
            return result is not None

    async def finish(self, thread: UUID, customer: UUID, proposal: UUID, result: dict) -> None:
        async with self.pool.connection() as connection:
            await connection.execute(
                """update proposals set state='finished', result=%s
                   where id=%s and thread_id=%s and customer_id=%s and state='executing'""",
                (Jsonb(result), proposal, thread, customer),
            )

# ShopCompass assistant

Python 3.12+ service for the storefront chat. The Next.js storefront forwards
same-origin requests to FastAPI. Groq calls and Postgres connections stay on the
server.

## Configure

Apply these migrations in order before running checkpoint setup.

1. `supabase/migrations/20261209000500_demo_order_fulfillment.sql` if it has not already been applied
2. `supabase/migrations/20261209000600_assistant_conversations.sql`
3. `supabase/migrations/20261209000700_assistant_proposals.sql`
4. `supabase/migrations/20261211000100_assistant_conversation_leases.sql`
5. `supabase/migrations/20261211000300_assistant_usage_window_index.sql`

Provision a dedicated PostgreSQL login that inherits
`shopcompass_assistant_runtime`. Use that login for checkpoint setup and service
connections. The service needs a direct PostgreSQL connection or the Supabase
session-mode pooler. Hosted connections must use `sslmode=verify-full` and a
trusted PostgreSQL server certificate.

Set these environment variables for the Python process.

- `ASSISTANT_DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `GROQ_API_KEY`
- `SHOPCOMPASS_ASSISTANT_BRIDGE_KEY` with a random value of at least 32 characters
- Optional `ASSISTANT_GROQ_MODEL`

Groq enforces provider quotas. ShopCompass applies per-minute chat limits to
signed-in accounts, guest sessions, and guest networks.

For local Swagger UI, add `ASSISTANT_ENABLE_DOCS=1` to `.env.local`, restart
FastAPI, and open [localhost:8001/docs](http://localhost:8001/docs).

From this folder, run:

```sh
uv sync --locked
uv run python -m app.setup
uv run python -m app.run
```

Set `SHOPCOMPASS_ASSISTANT_URL=http://127.0.0.1:8001` and the matching
`SHOPCOMPASS_ASSISTANT_BRIDGE_KEY` in the storefront's server environment when
running the two processes independently.
In deployments where forwarding changes the request origin, set
`SHOPCOMPASS_STOREFRONT_ORIGIN` to the exact browser-facing origin.
Guests are also rate-limited per network. Outside Vercel, set
`SHOPCOMPASS_CLIENT_IP_HEADER` to the client-IP header that your own proxy
overwrites (for example `cf-connecting-ip`); without it, all guests share one
network limit.

## Deploy on Vercel

Use the repository root as the Vercel project root. The root `vercel.json`
deploys the Next.js storefront as the public `app` service and FastAPI as the
internal `assistant` service. The storefront calls FastAPI through its existing
server routes under `/api/assistant`. Vercel injects
`SHOPCOMPASS_INTERNAL_ASSISTANT_URL` into the storefront's functions through the
binding. Omit manual assistant URL settings in this project.

Set the storefront and assistant environment variables on the same project.
Use `sslmode=verify-full` and `sslrootcert=./supabase-ca.crt` in the assistant
database URL. A relative `sslrootcert` is resolved from this folder, whatever
directory the function starts in.
Run `vercel dev --local` from the repository root to develop both services
with the same routing and binding.

Run `uv run pytest` for controlled model tests. Set
`ASSISTANT_TEST_DATABASE_URL` to an isolated database that has the assistant
migration to include the FastAPI contract and PostgreSQL integration tests. These use a controlled
model and a Supabase HTTP fixture.

The model can propose orders and parcels. The storefront sends approval to the
server through a separate confirmation endpoint. Conversations and pending
actions can be deleted from the active chat. Hosting and automatic retention
are still deployment choices.

# ShopCompass assistant

Python 3.12+ service for the storefront chat. The Next.js storefront forwards
same-origin requests to FastAPI. Groq calls and Postgres connections stay on the
server.

## Configure

Apply `supabase/migrations/20261209000600_assistant_conversations.sql` before
running checkpoint setup. Provision a dedicated login role that inherits
`shopcompass_assistant_runtime`. Use that login for checkpoint setup and service
connections. The service needs a direct PostgreSQL connection or the Supabase
session-mode pooler, with TLS server verification for hosted connections.

Set these environment variables for the Python process.

- `ASSISTANT_DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `GROQ_API_KEY`
- `SHOPCOMPASS_ASSISTANT_BRIDGE_KEY` with a random value of at least 32 characters
- Optional `ASSISTANT_GROQ_MODEL` and `ASSISTANT_DAILY_TOKENS`

From this folder, run:

```sh
uv sync --locked
uv run python -m app.setup
uv run python -m app.run
```

Set `SHOPCOMPASS_ASSISTANT_URL=http://127.0.0.1:8001` and the matching
`SHOPCOMPASS_ASSISTANT_BRIDGE_KEY` in the storefront's server environment.
In deployments where forwarding changes the request origin, set
`SHOPCOMPASS_STOREFRONT_ORIGIN` to the exact browser-facing origin.

Run `uv run pytest` for controlled model tests. Set
`ASSISTANT_TEST_DATABASE_URL` to an isolated database that has the assistant
migration to include the FastAPI contract and PostgreSQL integration test.

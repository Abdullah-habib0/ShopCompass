# ShopCompass

ShopCompass is a shopping storefront with a conversational assistant. Browse products, manage your cart and favorites, prepare orders, and follow shipments through the warehouse and delivery.

[Open ShopCompass](https://shopcompass.vercel.app)

## What you can do

- Search and filter the catalog, compare products, and save favorites.
- Ask the assistant questions about products, your cart, orders, or shipping.
- Review checkout in chat. Change the quantity, cancel the review, or confirm the order with the on-screen button.
- Track orders and parcels, view warehouse items, and estimate shipping.

The storefront uses sample inventory and fulfillment. Checkout confirms a sample order, and no payment is collected.

## Stack

| Layer | Technology |
| --- | --- |
| Storefront | Next.js App Router, React, TypeScript |
| Shopping assistant | Python, FastAPI, LangGraph, Groq GPT-OSS 120B |
| Data and authentication | Supabase Auth and PostgreSQL with row-level security |
| Hosting | Vercel, with a public storefront and a private assistant service |

Next.js forwards chat requests to FastAPI. The assistant uses ShopCompass tools to read catalog and account data, prepare reviews, and request cart changes. LangGraph stores conversations in PostgreSQL. Order and parcel actions run only after the signed-in customer confirms a review.

## Run locally

### Storefront

Install Node.js **20.9 or later**, then run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). You can explore the storefront with the built-in sample catalog.

### Supabase and the assistant

1. Apply the SQL migrations in [`supabase/migrations/`](supabase/migrations/) in filename order. Load [`catalog.sql`](supabase/seed/catalog.sql) for the database-backed catalog. For sample order history, create the two Supabase Auth users required by [`customer-orders.sql`](supabase/seed/customer-orders.sql), then run that seed followed by [`order-tracking.sql`](supabase/seed/order-tracking.sql).
2. Copy [`.env.example`](.env.example) to `.env.local` in the repository root and fill in the settings below. Create a dedicated PostgreSQL login for the assistant as described in the [assistant setup guide](backend/assistant/README.md).
3. Install Python **3.12 or later** and `uv`. From the repository root, start the assistant in a separate terminal.

```sh
cd backend/assistant
uv sync --locked
uv run --env-file ../../.env.local python -m app.setup
uv run --env-file ../../.env.local python -m app.run
```

Run `app.setup` once for a newly configured database to initialize LangGraph checkpoints. With both services running, open the chat from the storefront.

| Environment variable | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Supabase project configuration for both services |
| `SHOPCOMPASS_CATALOG_SOURCE`, `SHOPCOMPASS_FAVORITES_SOURCE`, `SHOPCOMPASS_LOGISTICS_SOURCE` | Set each to `supabase` to use its database-backed feature after setup |
| `ASSISTANT_DATABASE_URL` | PostgreSQL connection string for the assistant's database login |
| `GROQ_API_KEY` | Groq credentials for the assistant |
| `SHOPCOMPASS_ASSISTANT_BRIDGE_KEY` | Shared server-side secret of at least 32 characters |
| `SHOPCOMPASS_ASSISTANT_URL` | Use `http://127.0.0.1:8001` when running the services separately |
| `ASSISTANT_GROQ_MODEL` | Optional model override. Defaults to `openai/gpt-oss-120b` |
| `ASSISTANT_ENABLE_DOCS` | Set to `1` to enable local FastAPI docs at [localhost:8001/docs](http://localhost:8001/docs) |

Keep `.env.local` and credentials out of Git.

## Deploy to Vercel

Use the repository root as the Vercel project root. [`vercel.json`](vercel.json) defines the public `app` service and the internal `assistant` service, connected through a private service binding. Set environment variables in that Vercel project. The binding supplies the assistant URL automatically.

See the [assistant deployment guide](backend/assistant/README.md#deploy-on-vercel) for PostgreSQL TLS and service configuration.

## Checks

```sh
npm run typecheck
npm run build

cd backend/assistant
uv run ruff check .
uv run pytest
```

The assistant tests use a controlled model. The PostgreSQL integration test also needs `ASSISTANT_TEST_DATABASE_URL` pointing to an isolated migrated test database.

## Project layout

| Directory | Contents |
| --- | --- |
| [`app/`](app/) | Storefront pages, UI, and API routes |
| [`backend/`](backend/) | Server-side storefront services and the assistant bridge |
| [`backend/assistant/`](backend/assistant/) | FastAPI endpoints, LangGraph workflow, tools, and tests |
| [`supabase/`](supabase/) | Database migrations, seeds, and SQL tests |

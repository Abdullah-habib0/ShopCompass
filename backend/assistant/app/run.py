"""Run the agent locally using a PostgreSQL-compatible event loop on Windows."""
import asyncio

import uvicorn


def event_loop():
    return asyncio.SelectorEventLoop()


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="127.0.0.1", port=8001, loop="app.run:event_loop", access_log=False)

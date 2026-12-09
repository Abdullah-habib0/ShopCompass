"""Create LangGraph tables after the ShopCompass assistant migration is applied."""
import asyncio
from os import environ

from app.repositories.database import setup_checkpoints
from app.run import event_loop

if __name__ == "__main__":
    asyncio.run(setup_checkpoints(environ["ASSISTANT_DATABASE_URL"]), loop_factory=event_loop)

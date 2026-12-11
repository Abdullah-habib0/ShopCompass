import json
from datetime import UTC, datetime

from langchain_core.messages import AIMessage, ToolMessage
from langgraph.types import interrupt


def current_proposal(values: dict) -> dict | None:
    pending = values.get("pending_proposal")
    return pending["proposal"] if pending else None


def public_proposal(proposal: dict) -> dict:
    return {key: proposal[key] for key in ("id", "kind", "payload", "expires_at")}


def proposal_expired(proposal: dict) -> bool:
    return datetime.fromisoformat(proposal["expires_at"]) <= datetime.now(UTC)


def pause_proposal(state: dict) -> dict:
    pending = state["pending_proposal"]
    result = interrupt(public_proposal(pending["proposal"]))
    messages = []
    if "message_id" in pending:
        messages.append(ToolMessage(id=pending["message_id"], tool_call_id=pending["tool_call_id"],
                                    content=json.dumps({"status": "finished", "message": result["reply"]})))
    messages.append(AIMessage(content=result["reply"]))
    updates = {"pending_proposal": None, "messages": messages}
    if result.get("dismissed"):
        updates["dismissed_proposal"] = pending["proposal"]["id"]
    return updates

from contextlib import aclosing

from langchain_core.messages import AIMessage, AIMessageChunk

from app.services.chat_presentation import reply_text


async def graph_events(graph, inputs: dict, config: dict, context):
    """Forward only visible model text and keep tool calls on the server."""
    state: dict = {}
    showing_text = False
    calling_tool = False
    async with aclosing(graph.astream(
        inputs, config, context=context, stream_mode=["messages", "values"], version="v2",
    )) as stream:
        async for item in stream:
            if item["type"] == "values":
                state = item["data"]
                messages = state.get("messages", [])
                if messages and isinstance(messages[-1], AIMessage) and messages[-1].tool_calls:
                    if showing_text:
                        yield {"type": "reset"}
                    showing_text, calling_tool = False, False
                continue
            if item["type"] != "messages":
                continue
            chunk, metadata = item["data"]
            if metadata.get("langgraph_node") != "model" or not isinstance(chunk, AIMessageChunk):
                continue
            if chunk.tool_call_chunks or chunk.tool_calls or chunk.invalid_tool_calls:
                if showing_text:
                    yield {"type": "reset"}
                showing_text, calling_tool = False, True
            if not calling_tool and (text := reply_text(chunk)):
                showing_text = True
                yield {"type": "delta", "text": text}
    yield {"type": "state", "data": state}

import json

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.services.chat_presentation import chat_messages, latest_answer


def tool_results(tool, call_id, products):
    return [
        AIMessage(content="", tool_calls=[{"name": tool, "args": {}, "id": call_id}]),
        ToolMessage(tool_call_id=call_id, content=json.dumps({"products": products})),
    ]


def test_catalog_cards_can_be_restored_from_old_turns():
    products = [
        {
            "id": f"sneaker-{number}", "name": f"Sneaker {number}", "price": 49,
            "category": "Sneakers", "stock": "In stock", "rating": 4.8, "sold": 12, "image": number,
        }
        for number in range(5)
    ]
    first_turn = [
        HumanMessage(content="I want to buy shoes"),
        *tool_results("search_products", "first-search", products),
        AIMessage(content="Here are some options. | Shoe | Price | |-----|-----| | Sneaker 0 | $49 |"),
    ]
    comparison = [
        HumanMessage(content="Compare these four"),
        *tool_results("compare_products", "compare", products[1:]),
        AIMessage(content="The options are the same price."),
    ]
    follow_up = [HumanMessage(content="Thanks"), AIMessage(content="You’re welcome.")]

    first_answer = latest_answer(first_turn)
    assert first_answer["text"] == "Here are some options."
    assert [item["href"] for item in first_answer["products"]] == [
        "/products/sneaker-0", "/products/sneaker-1", "/products/sneaker-2",
    ]
    history = chat_messages(first_turn + comparison + follow_up)
    assert history[1] == first_answer
    assert len(history[3]["products"]) == 4
    assert history[5]["products"] == []

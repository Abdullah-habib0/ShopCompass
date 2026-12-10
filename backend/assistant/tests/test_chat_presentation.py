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


ORDERS = {"orders": [
    {
        "reference": "SC-261209-52467C73F9A54C8A", "ordered_on": "2026-12-09", "status": "Ordered",
        "warehouse": None, "parcel_reference": None, "href": "/orders/SC-261209-52467C73F9A54C8A",
        "items": [{"name": "Trail Cotton Twill Cap · Forest", "quantity": 1}], "additional_product_count": 0,
    },
    {
        "reference": "SC-261128-0042", "ordered_on": "2026-11-28", "status": "In customs",
        "warehouse": None, "parcel_reference": None, "href": "/orders/SC-261128-0042",
        "items": [{"name": "Moss 68 Wireless Mechanical Keyboard", "quantity": 1}, {"name": None, "quantity": 2}],
        "additional_product_count": 1,
    },
]}


def order_turn(tool, payload, reply):
    return [
        HumanMessage(content="Show me my orders"),
        AIMessage(content="", tool_calls=[{"name": tool, "args": {}, "id": "orders"}]),
        ToolMessage(tool_call_id="orders", content=json.dumps(payload)),
        AIMessage(content=reply),
    ]


def test_order_lists_become_cards_and_tables_are_dropped():
    table = ("Your recent orders\n| Reference | Status |\n|---|---|\n"
             "| SC-261209-52467C73F9A54C8A | Ordered |\n| SC-261128-0042 | In customs |")
    answer = latest_answer(order_turn("list_orders", ORDERS, table))
    assert answer["text"] == "Your recent orders"
    assert [order["items"][0]["name"] for order in answer["orders"]] == [
        "Trail Cotton Twill Cap · Forest", "Moss 68 Wireless Mechanical Keyboard",
    ]
    assert answer["orders"][1]["additional_product_count"] == 1 and answer["orders"][1]["items"][1]["name"] is None
    assert answer["products"] == []
    assert chat_messages(order_turn("list_orders", ORDERS, table))[-1]["orders"] == answer["orders"]


def test_single_order_and_failed_lookups():
    single = latest_answer(order_turn("get_order", ORDERS["orders"][1], "That order is in customs."))
    assert single["text"] == "That order is in customs." and len(single["orders"]) == 1
    failed = latest_answer(order_turn("get_order", {"error": "Order unavailable."}, "I couldn't find that order."))
    assert failed["orders"] == []
    empty_reply = latest_answer(order_turn("list_warehouse_orders", ORDERS, ""))
    assert empty_reply["text"] == "Here are your orders." and len(empty_reply["orders"]) == 2

import asyncio
from uuid import uuid4

import pytest

from app.services.cart import (
    CartLine,
    CartService,
    CartSnapshot,
    accepted_options,
    name_color,
    product_options,
)
from app.services.fulfillment import FulfillmentService


def product(name: str, category: str = "Fashion", **overrides) -> dict:
    return {
        "id": "terrace-rugby-shirt", "name": name, "category": category, "price": 32,
        "stock": "In stock", "option_label": None, **overrides,
    }


SHIRT = product("Terrace Stripe Rugby Shirt · Navy and Cream")


class Catalog:
    def __init__(self, item: dict):
        self.item = item

    async def details(self, _ids):
        return {"products": [self.item]}


@pytest.mark.parametrize(("name", "color"), [
    ("Terrace Stripe Rugby Shirt · Navy and Cream", "Navy and Cream"),
    ("Felt Coasters · Olive, Set of 4", "Olive"),
    ("Trail Cotton Twill Cap · Forest · 58 cm fit", "Forest"),
    ("Hydra Gel Cream · 50 ml", None),
    ("Stoneware Planter · Small", None),
    ("Linen Napkins · Set of 2", None),
    ("Field Canvas Crossbody Bag", None),
])
def test_name_color(name, color):
    assert name_color(name) == color


def test_named_colour_replaces_category_colours():
    assert product_options(SHIRT) == ["Navy and Cream · One size"]
    assert product_options(product("Field Canvas Crossbody Bag")) == [
        "Sand · One size", "Olive · One size", "Charcoal · One size",
    ]
    sneaker = product("Pavement Skate Low · Black and White", "Sneakers", id="pavement-skate-low")
    assert product_options(sneaker) == [f"Black and White · EU {size}" for size in (38, 39, 40, 41)]
    variant = product("Daybreak Poplin Shirt · White · Size XS", option_label="Size XS")
    assert product_options(variant) == accepted_options(variant) == ["Size XS"]


def test_agent_adds_the_colour_in_the_name():
    result = asyncio.run(CartService(Catalog(SHIRT)).prepare(
        CartSnapshot(lines=[]), "add", CartLine(id=SHIRT["id"], quantity=1, option="default"),
    ))
    assert result["cart_directive"]["line"]["option"] == "Navy and Cream · One size"


def test_carts_saved_with_the_old_placeholder_colour_still_work():
    legacy = CartSnapshot(revision=uuid4(), lines=[CartLine(id=SHIRT["id"], quantity=1, option="Sand · One size")])
    updated = asyncio.run(CartService(Catalog(SHIRT)).prepare(
        legacy, "set_quantity", CartLine(id=SHIRT["id"], quantity=2, option="default"),
    ))
    assert updated["cart_directive"]["line"]["option"] == "Sand · One size"
    order = asyncio.run(FulfillmentService(None, Catalog(SHIRT), None).prepare_order(legacy))
    assert order["proposal"]["payload"]["items"][0]["option"] == "Sand · One size"

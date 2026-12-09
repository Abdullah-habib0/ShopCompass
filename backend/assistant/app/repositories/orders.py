from app.clients.supabase import Supabase

ORDER_FIELDS = (
    "reference,ordered_on,status,warehouse,parcel_reference,consolidated_parcel_reference,"
    "weight_kg,length_cm,width_cm,height_cm,customer_order_items(product_id,quantity)"
)


class OrdersRepository:
    def __init__(self, store: Supabase):
        self.store = store

    async def orders(self, token: str, limit: int, *, warehouse: bool = False) -> list:
        filters = {"status": "eq.In warehouse", "warehouse": "not.is.null"} if warehouse else {}
        return await self.store.query("customer_orders", {
            "select": ORDER_FIELDS, "order": "ordered_on.desc,reference",
            "limit": str(limit), **filters,
        }, token)

    async def get(self, token: str, references: list[str], column: str = "reference") -> list:
        return await self.store.query("customer_orders", {
            "select": ORDER_FIELDS, column: "in.(" + ",".join(references) + ")",
        }, token)

    async def parcel(self, token: str, reference: str) -> list:
        return await self.store.query("customer_parcels", {
            "select": "reference,destination,weight_kg,packed_at,shipped_at,customs_at,delivered_at",
            "reference": "eq." + reference,
        }, token)

    async def events(self, token: str, reference: str) -> list:
        return await self.store.query("customer_tracking_events", {
            "select": "status,occurred_at", "order_reference": "eq." + reference,
            "order": "sequence.desc", "limit": "6",
        }, token)

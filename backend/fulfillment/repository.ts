import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DemoOrderLine } from '../../lib/demo-fulfillment';

const parcelColumns = 'reference,destination,weight_kg,packed_at,shipped_at,customs_at,delivered_at';
type ParcelRow = {
  reference: string; destination: string; weight_kg: number;
  packed_at: string; shipped_at: string | null; customs_at: string | null; delivered_at: string | null;
};

export function insertDemoOrder(client: SupabaseClient, requestId: string, items: DemoOrderLine[]) {
  return client.rpc('place_demo_order', { p_request_id: requestId, p_items: items });
}

export function checkInDemoOrder(client: SupabaseClient, reference: string) {
  return client.rpc('receive_demo_order', { p_reference: reference });
}

export function packDemoParcel(client: SupabaseClient, references: string[], destination: string) {
  return client.rpc('consolidate_demo_orders', { p_references: references, p_destination: destination });
}

export function advanceDemoParcel(client: SupabaseClient, reference: string, expected: string) {
  return client.rpc('advance_demo_parcel', { p_reference: reference, p_expected: expected });
}

export function listParcels(client: SupabaseClient) {
  return client.from('customer_parcels').select(parcelColumns).order('packed_at', { ascending: false })
    .overrideTypes<ParcelRow[], { merge: false }>();
}

export async function findParcel(client: SupabaseClient, reference: string) {
  const [parcel, orders] = await Promise.all([
    client.from('customer_parcels').select(parcelColumns).eq('reference', reference).maybeSingle()
      .overrideTypes<ParcelRow | null, { merge: false }>(),
    client.from('customer_orders').select('reference').eq('consolidated_parcel_reference', reference).order('reference'),
  ]);
  return parcel.error || orders.error || !parcel.data ? null : { ...parcel.data, orders: orders.data.map((order) => order.reference) };
}

export async function readOrderFulfillment(client: SupabaseClient, reference: string) {
  const { data } = await client.from('customer_orders')
    .select('demo_request_id,consolidated_parcel_reference,customer_order_items(product_id,unit_price_usd,selected_option)')
    .eq('reference', reference).maybeSingle();
  return data;
}

import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DemoOrder } from '../lib/orders';

const orderColumns = 'reference, ordered_on, status, weight_kg, length_cm, width_cm, height_cm, warehouse, parcel_reference, destination, customer_order_items(product_id, quantity)';
const validReference = /^SCP?-\d{6}-\d{4}$/i;

type OrderRow = {
  reference: string;
  ordered_on: string;
  status: DemoOrder['status'];
  weight_kg: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
  warehouse: DemoOrder['warehouse'] | null;
  parcel_reference: string | null;
  destination: string | null;
  customer_order_items: { product_id: string; quantity: number }[];
};

function toOrder(row: OrderRow): DemoOrder {
  return {
    reference: row.reference,
    date: row.ordered_on,
    status: row.status,
    weight: row.weight_kg,
    dimensions: [row.length_cm, row.width_cm, row.height_cm],
    warehouse: row.warehouse ?? undefined,
    parcel: row.parcel_reference && row.destination ? { reference: row.parcel_reference, destination: row.destination } : undefined,
    items: row.customer_order_items.map(({ product_id, quantity }) => ({ id: product_id, quantity })),
  };
}

export async function listCustomerOrders(client: SupabaseClient) {
  const { data, error } = await client.from('customer_orders').select(orderColumns)
    .order('ordered_on', { ascending: false }).order('reference').overrideTypes<OrderRow[], { merge: false }>();
  return error ? { error: true } as const : { orders: (data ?? []).map(toOrder) };
}

export async function findCustomerOrder(client: SupabaseClient, reference: string) {
  if (!validReference.test(reference)) return { order: null };
  const lookup = reference.toUpperCase();
  const { data, error } = await client.from('customer_orders').select(orderColumns)
    .eq(lookup.startsWith('SCP-') ? 'parcel_reference' : 'reference', lookup).maybeSingle()
    .overrideTypes<OrderRow | null, { merge: false }>();
  return error ? { error: true } as const : { order: data ? toOrder(data) : null };
}

export function safeOrderDestination(value: unknown) {
  if (typeof value !== 'string') return '/orders';
  return /^\/orders(?:\/SCP?-\d{6}-\d{4}|\?view=(?:orders|warehouse|parcels))?$/i.test(value) ? value : '/orders';
}

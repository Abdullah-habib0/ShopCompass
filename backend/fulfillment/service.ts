import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { maxDemoOrderLines, orderReferencePattern, parcelReferencePattern, parcelSteps, type DemoOrderLine } from '../../lib/demo-fulfillment';
import { isDestination } from '../../lib/shipping';
import { advanceDemoParcel, checkInDemoOrder, findParcel, insertDemoOrder, listParcels, packDemoParcel, readOrderFulfillment } from './repository';

const requestPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const productPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
type FulfillmentResult = { reference: string } | { error: string };

function isOrderLine(value: unknown): value is DemoOrderLine {
  if (!value || typeof value !== 'object') return false;
  const line = value as Partial<DemoOrderLine>;
  return typeof line.id === 'string' && line.id.length <= 128 && productPattern.test(line.id)
    && typeof line.quantity === 'number' && Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 10
    && typeof line.price === 'number' && line.price > 0 && line.price < 1_000_000
    && typeof line.option === 'string' && line.option.trim().length > 0 && line.option.length <= 80;
}

export async function placeOrder(client: SupabaseClient, requestId: unknown, lines: unknown): Promise<FulfillmentResult> {
  if (typeof requestId !== 'string' || !requestPattern.test(requestId) || !Array.isArray(lines)
    || !lines.length || lines.length > maxDemoOrderLines || !lines.every(isOrderLine)
    || new Set(lines.map(({ id }) => id)).size !== lines.length) return { error: 'Check the items in your cart.' };

  const { data, error } = await insertDemoOrder(client, requestId, lines);
  if (error?.code === '55000') return { error: 'A price or stock level has changed. Remove the item and add it again from its product page.' };
  if (error || typeof data !== 'string' || !orderReferencePattern.test(data)) {
    return { error: 'Order placement is unavailable right now. Try again in a moment.' };
  }
  return { reference: data };
}

export async function receiveOrder(client: SupabaseClient, reference: unknown): Promise<FulfillmentResult> {
  if (typeof reference !== 'string' || !orderReferencePattern.test(reference)) return { error: 'Order unavailable.' };
  const { error } = await checkInDemoOrder(client, reference.toUpperCase());
  return error ? { error: 'This order cannot be checked in. Refresh My Orders and try again.' } : { reference: reference.toUpperCase() };
}

export async function consolidateOrders(client: SupabaseClient, references: unknown[], destination: unknown): Promise<FulfillmentResult> {
  if (typeof destination !== 'string' || !isDestination(destination) || !references.length
    || references.length > maxDemoOrderLines || !references.every((ref): ref is string =>
      typeof ref === 'string' && orderReferencePattern.test(ref))) return { error: 'Select eligible warehouse orders and a destination.' };
  const normalized = references.map((ref) => ref.toUpperCase());
  if (new Set(normalized).size !== normalized.length) return { error: 'Select each warehouse order once.' };
  const { data, error } = await packDemoParcel(client, normalized, destination);
  if (error || typeof data !== 'string' || !parcelReferencePattern.test(data)) {
    return { error: 'Choose unpacked orders that are ready in the same warehouse.' };
  }
  return { reference: data };
}

export async function progressParcel(client: SupabaseClient, reference: unknown, expected: unknown): Promise<FulfillmentResult> {
  if (typeof reference !== 'string' || !parcelReferencePattern.test(reference)
    || !parcelSteps.some((step) => step.next && step.status === expected)) return { error: 'Parcel unavailable.' };
  const { error } = await advanceDemoParcel(client, reference.toUpperCase(), String(expected));
  return error ? { error: 'The parcel could not advance. Refresh tracking for its current status.' } : { reference: reference.toUpperCase() };
}

function parcelSummary(row: NonNullable<Awaited<ReturnType<typeof findParcel>>> | NonNullable<Awaited<ReturnType<typeof listParcels>>['data']>[number]) {
  const timestamps = [row.packed_at, row.shipped_at, row.customs_at, row.delivered_at];
  const events = parcelSteps.flatMap(({ status, detail }, index) => {
    const time = timestamps[index];
    return time ? [{ status, title: status, detail, time }] : [];
  });
  const stage = parcelSteps[events.length - 1];
  return { reference: row.reference, destination: row.destination, weight: row.weight_kg, stage, events };
}

export async function getParcels(client: SupabaseClient) {
  const { data } = await listParcels(client);
  return (data ?? []).map(parcelSummary);
}

export async function getParcel(client: SupabaseClient, reference: string) {
  if (!parcelReferencePattern.test(reference)) return null;
  const data = await findParcel(client, reference.toUpperCase());
  return data ? { ...parcelSummary(data), orders: data.orders } : null;
}

export async function getOrderFulfillment(client: SupabaseClient, reference: string) {
  const data = await readOrderFulfillment(client, reference);
  return data ? {
    canCheckIn: Boolean(data.demo_request_id),
    parcel: data.consolidated_parcel_reference,
    lines: data.customer_order_items.map((line) => ({
      id: line.product_id, price: line.unit_price_usd, option: line.selected_option,
    })),
  } : null;
}

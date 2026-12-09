import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parcelSteps } from '../../lib/demo-fulfillment';
import { stageNames, type TrackingEvent } from '../../lib/orders';

// Keep older saved events readable without changing their records or timestamps.
const savedEventCopy = new Map([
  ['ShopCompass received your demo order.', 'ShopCompass received your order.'],
  ['The demo seller confirmed the purchase.', 'The purchase was confirmed.'],
  ['East warehouse checked in the demo order.', 'Your order was checked in at East warehouse.'],
  ['The warehouse packed this order into your demo parcel.', parcelSteps[0].detail],
  ['The demo carrier collected the parcel.', parcelSteps[1].detail],
  ['The demo parcel reached destination customs.', parcelSteps[2].detail],
  ['The demo carrier recorded delivery.', parcelSteps[3].detail],
]);

/** Reads ordered warehouse and parcel events under the customer's existing Supabase session. */
export async function readCustomerTracking(client: SupabaseClient, orderReference: string): Promise<TrackingEvent[] | null> {
  const { data, error } = await client.from('customer_tracking_events')
    .select('status,title,detail,occurred_at').eq('order_reference', orderReference).order('sequence');
  if (error || !data) return null;
  const events: TrackingEvent[] = [];
  for (const row of data) {
    const status = stageNames.find((value) => value === row.status);
    if (!status || typeof row.title !== 'string' || typeof row.detail !== 'string' ||
        typeof row.occurred_at !== 'string' || Number.isNaN(Date.parse(row.occurred_at))) return null;
    events.push({ status, title: row.title, detail: savedEventCopy.get(row.detail) ?? row.detail, time: row.occurred_at });
  }
  return events;
}

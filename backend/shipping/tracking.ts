import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { stageNames, type TrackingEvent } from '../../lib/orders';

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
    events.push({ status, title: row.title, detail: row.detail, time: row.occurred_at });
  }
  return events;
}

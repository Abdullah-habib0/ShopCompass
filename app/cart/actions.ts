'use server';

import { placeOrder } from '../../backend/fulfillment/service';
import { getOrderSession } from '../../backend/supabase/server';
import type { DemoOrderLine } from '../../lib/demo-fulfillment';

export async function placeCartOrder(requestId: string, lines: DemoOrderLine[]) {
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return { error: 'Sign in to place your demo order.' };
  return placeOrder(session.supabase, requestId, lines);
}

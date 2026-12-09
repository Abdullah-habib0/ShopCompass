import 'server-only';
import { listCustomerOrders } from '../orders';
import { getOrderSession } from '../supabase/server';
import { estimateForSelection } from './quote';
export { readCustomerTracking as getOrderTracking } from './tracking';

/** Uses saved warehouse records only after the owner enables the hosted logistics slice. */
export function usesDatabaseLogistics() {
  return process.env.SHOPCOMPASS_LOGISTICS_SOURCE === 'supabase';
}

export async function getShippingOrders() {
  if (!usesDatabaseLogistics()) return { mode: 'demo' } as const;
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return { mode: 'guest' } as const;
  const result = await listCustomerOrders(session.supabase);
  return 'error' in result ? { mode: 'unavailable' } as const : { mode: 'signed-in', orders: result.orders } as const;
}

export async function getShippingEstimate(references: readonly unknown[], destination: unknown) {
  const result = await getShippingOrders();
  if (result.mode === 'guest') return { error: 'Sign in to get a shipping estimate.' };
  if (result.mode !== 'signed-in') return { error: 'Shipping estimates are unavailable right now.' };
  return estimateForSelection(result.orders, references, destination);
}

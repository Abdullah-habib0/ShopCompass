import type { DemoOrder } from '../../lib/orders';
import { estimateShipping, isDestination, isEligible } from '../../lib/shipping';
import { orderReferencePattern } from '../../lib/demo-fulfillment';

const maxWarehouseItems = 20;

/** Rejects a selection when any requested order falls outside the eligible, account-scoped list. */
export function estimateForSelection(orders: readonly DemoOrder[], references: readonly unknown[], destination: unknown) {
  if (typeof destination !== 'string' || !isDestination(destination)) return { error: 'Select a destination country to get an estimate.' };
  if (!references.length || references.length > maxWarehouseItems ||
      !references.every((id): id is string => typeof id === 'string' && orderReferencePattern.test(id))) {
    return { error: 'Select between 1 and 20 eligible warehouse items.' };
  }
  const unique = new Set(references.map((id) => id.toUpperCase()));
  const selected = orders.filter((order) => unique.has(order.reference) && isEligible(order));
  if (selected.length !== unique.size) return { error: 'One or more warehouse items are unavailable for this estimate.' };
  if (new Set(selected.map((order) => order.warehouse)).size > 1) return { error: 'Choose items from the same warehouse.' };
  return { quote: estimateShipping(selected, destination) };
}

import type { DemoOrder } from './orders';

export const destinations = {
  'United States': { base: 13, days: 8 }, Canada: { base: 14, days: 9 }, 'United Kingdom': { base: 12, days: 7 },
  Pakistan: { base: 9, days: 6 }, Australia: { base: 16, days: 9 }, 'Dubai, United Arab Emirates': { base: 10, days: 5 },
} as const;
export type Destination = keyof typeof destinations;

export function isDestination(input: string): input is Destination {
  return Object.hasOwn(destinations, input);
}

export function isEligible(order: DemoOrder) {
  return order.status === 'In warehouse' && !order.parcel && Boolean(order.warehouse && order.weight > 0 && order.dimensions.every((side) => side > 0));
}

export function estimateShipping(orders: DemoOrder[], destination: Destination) {
  const { base, days } = destinations[destination];
  const weight = orders.reduce((total, order) => total + order.weight, 0);
  const volume = orders.reduce((total, order) => total + order.dimensions.reduce((size, side) => size * side, 1), 0);
  const billableWeight = Math.ceil(Math.max(weight, volume / 5000) * 2) / 2;
  const lines = [
    { name: 'Economy tracked', eta: `${days + 4}–${days + 9} business days`, price: base + billableWeight * 6 },
    { name: 'Priority tracked', eta: `${days}–${days + 3} business days`, price: base + 8 + billableWeight * 8.5 },
    { name: 'Express courier', eta: `${Math.max(2, days - 4)}–${days} business days`, price: base + 18 + billableWeight * 12 },
  ];
  return { destination, billableWeight, lines };
}

import type { DemoCustomer } from '../app/demo-session';
import { catalog } from './catalog';

export const stageNames = ['Ordered', 'Purchased', 'In warehouse', 'Inspecting', 'Parcel packed', 'Shipped', 'In customs', 'Delivered', 'Issue'] as const;
export type OrderStage = typeof stageNames[number];
export type TrackingEvent = { status: OrderStage; title: string; detail: string; time: string };
export type DemoOrder = {
  reference: string;
  date: string;
  items: { id: string; quantity: number }[];
  status: OrderStage;
  weight: number;
  dimensions: [number, number, number];
  warehouse?: 'East warehouse' | 'South warehouse';
  parcel?: { reference: string; destination: string };
};

const orders: Record<DemoCustomer, DemoOrder[]> = {
  'Test Customer A': [
    { reference: 'SC-261128-0042', date: '2026-11-28', items: [{ id: 'moss-68', quantity: 1 }, { id: 'field-canvas', quantity: 1 }], status: 'In customs', weight: 1.8, dimensions: [39, 26, 15], parcel: { reference: 'SCP-261204-0318', destination: 'United States' } },
    { reference: 'SC-261203-0087', date: '2026-12-03', items: [{ id: 'court-82', quantity: 1 }], status: 'In warehouse', weight: 1.25, dimensions: [33, 21, 13], warehouse: 'East warehouse' },
    { reference: 'SC-261205-0094', date: '2026-12-05', items: [{ id: 'stoneware-ribbed', quantity: 2 }], status: 'In warehouse', weight: 0.95, dimensions: [25, 18, 14], warehouse: 'East warehouse' },
    { reference: 'SC-261206-0101', date: '2026-12-06', items: [{ id: 'studio-wireless', quantity: 1 }], status: 'Inspecting', weight: 0.6, dimensions: [23, 20, 9], warehouse: 'East warehouse' },
    { reference: 'SC-261207-0110', date: '2026-12-07', items: [{ id: 'porch-cat', quantity: 1 }], status: 'Purchased', weight: 0.3, dimensions: [12, 10, 10] },
    { reference: 'SC-261118-0021', date: '2026-11-18', items: [{ id: 'ridge-jacket', quantity: 1 }], status: 'Delivered', weight: 1.1, dimensions: [34, 27, 11], parcel: { reference: 'SCP-261123-0262', destination: 'Canada' } },
  ],
  'Test Customer B': [
    { reference: 'SC-261202-0065', date: '2026-12-02', items: [{ id: 'arc-lamp', quantity: 1 }], status: 'In warehouse', weight: 1.5, dimensions: [34, 22, 18], warehouse: 'South warehouse' },
    { reference: 'SC-261207-0108', date: '2026-12-07', items: [{ id: 'rice-barrier', quantity: 1 }], status: 'Ordered', weight: 0.25, dimensions: [12, 9, 7] },
  ],
};

export function getOrders(customer: DemoCustomer) { return orders[customer]; }
export function getOrder(customer: DemoCustomer, reference: string) {
  return orders[customer].find((order) => order.reference.toLowerCase() === reference.toLowerCase() || order.parcel?.reference.toLowerCase() === reference.toLowerCase());
}
export function getOrderItems(order: DemoOrder) {
  return order.items.flatMap(({ id, quantity }) => {
    const product = catalog.find((entry) => entry.id === id);
    return product ? [{ product, quantity }] : [];
  });
}
export function orderDate(value: string) {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

const stages: { status: OrderStage; title: string; hours: number; detail: string }[] = [
  { status: 'Ordered', title: 'Ordered', hours: 0, detail: 'ShopCompass received the order.' },
  { status: 'Purchased', title: 'Purchased', hours: 5, detail: 'The seller confirmed the purchase.' },
  { status: 'In warehouse', title: 'Arrived at warehouse', hours: 41, detail: 'The warehouse checked the item in.' },
  { status: 'Inspecting', title: 'Inspection', hours: 46, detail: 'The warehouse recorded the visible condition.' },
  { status: 'Parcel packed', title: 'Parcel packed', hours: 84, detail: 'The parcel was packed and measured.' },
  { status: 'Shipped', title: 'Shipped', hours: 121, detail: 'The carrier collected the parcel.' },
  { status: 'In customs', title: 'Customs', hours: 172, detail: 'The destination authority is processing the parcel.' },
  { status: 'Delivered', title: 'Delivered', hours: 219, detail: 'The carrier recorded the delivery.' },
];

export function getTrackingEvents(order: DemoOrder) {
  const count = stages.findIndex((event) => event.status === order.status) + 1;
  const orderedAt = Date.parse(`${order.date}T09:00:00Z`);
  return stages.slice(0, count || 1).map((event) => ({
    ...event,
    time: new Date(orderedAt + event.hours * 60 * 60 * 1000).toISOString(),
  }));
}

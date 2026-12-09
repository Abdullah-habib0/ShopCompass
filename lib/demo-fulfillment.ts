export const orderReferencePattern = /^SC-\d{6}-(?:\d{4}|[A-F0-9]{16})$/i;
export const parcelReferencePattern = /^SCP-\d{6}-(?:\d{4}|[A-F0-9]{16})$/i;
export const maxDemoOrderLines = 20;

export const parcelSteps = [
  { status: 'Parcel packed', detail: 'Your parcel was packed at the warehouse.', next: 'Mark as shipped' },
  { status: 'Shipped', detail: 'Your parcel was dispatched.', next: 'Mark as in customs' },
  { status: 'In customs', detail: 'Your parcel reached destination customs.', next: 'Mark as delivered' },
  { status: 'Delivered', detail: 'Your parcel was marked as delivered.', next: null },
] as const;

export type DemoOrderLine = { id: string; quantity: number; price: number; option: string };

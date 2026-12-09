export const orderReferencePattern = /^SC-\d{6}-(?:\d{4}|[A-F0-9]{16})$/i;
export const parcelReferencePattern = /^SCP-\d{6}-(?:\d{4}|[A-F0-9]{16})$/i;
export const maxDemoOrderLines = 20;

export const parcelSteps = [
  { status: 'Parcel packed', detail: 'The warehouse packed your demo parcel.', next: 'Simulate dispatch' },
  { status: 'Shipped', detail: 'The demo carrier collected the parcel.', next: 'Simulate customs arrival' },
  { status: 'In customs', detail: 'The demo parcel reached destination customs.', next: 'Simulate delivery' },
  { status: 'Delivered', detail: 'The demo carrier recorded delivery.', next: null },
] as const;

export type DemoOrderLine = { id: string; quantity: number; price: number; option: string };

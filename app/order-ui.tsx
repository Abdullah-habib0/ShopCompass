import { AlertTriangle, Camera, CheckCircle2, Clock3, Package, PackageCheck, ShoppingBag, Truck } from 'lucide-react';
import type { getTrackingEvents, OrderStage } from '../lib/orders';

const statusStyles = {
  Ordered: [ShoppingBag, 'info'], Purchased: [CheckCircle2, 'success'], 'In warehouse': [Package, 'success'],
  Inspecting: [Camera, 'info'], 'Parcel packed': [PackageCheck, 'success'], Shipped: [Truck, 'info'],
  'In customs': [Clock3, 'warning'], Delivered: [CheckCircle2, 'success'], Issue: [AlertTriangle, 'error'],
} as const;

export function OrderStatus({ status }: { status: OrderStage }) {
  const [Icon, tone] = statusStyles[status];
  return <span className={`order-status ${tone}`}><Icon size={15} aria-hidden="true" />{status}</span>;
}

export function TrackingTimeline({ events, compact = false }: { events: ReturnType<typeof getTrackingEvents>; compact?: boolean }) {
  const format = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  return <ol className={`timeline tracking-timeline${compact ? ' compact-timeline' : ''}`}>{events.map((event) => {
    const [Icon] = statusStyles[event.status];
    return <li key={event.status}><span className="timeline-icon"><Icon size={18} aria-hidden="true" /></span><div>
      <strong>{event.title}</strong><span className="demo-event">Demo event</span>
      <p><time dateTime={event.time}>{format.format(new Date(event.time))} UTC</time></p>
      {!compact && <p>{event.detail}</p>}
    </div></li>;
  })}</ol>;
}

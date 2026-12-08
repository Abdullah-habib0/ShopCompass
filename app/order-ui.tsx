import { AlertTriangle, Camera, CheckCircle2, Clock3, Package, PackageCheck, ShoppingBag, Truck } from 'lucide-react';
import type { OrderStage } from '../lib/orders';

const statusStyles = {
  Ordered: [ShoppingBag, 'info'], Purchased: [CheckCircle2, 'success'], 'In warehouse': [Package, 'success'],
  Inspecting: [Camera, 'info'], 'Parcel packed': [PackageCheck, 'success'], Shipped: [Truck, 'info'],
  'In customs': [Clock3, 'warning'], Delivered: [CheckCircle2, 'success'], Issue: [AlertTriangle, 'error'],
} as const;

export function OrderStatus({ status }: { status: OrderStage }) {
  const [Icon, tone] = statusStyles[status];
  return <span className={`order-status ${tone}`}><Icon size={15} aria-hidden="true" />{status}</span>;
}

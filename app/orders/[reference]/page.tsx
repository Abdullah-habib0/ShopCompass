import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { OrderDetail, OrderDetailView } from './order-detail-view';
import { AccountNotice } from '../../demo-session';
import { findCustomerOrder } from '../../../backend/orders';
import { getOrderSession } from '../../../backend/supabase/server';
import { getOrderTracking, usesDatabaseLogistics } from '../../../backend/shipping/service';
import { getOrderFulfillment, getParcel } from '../../../backend/fulfillment/service';
import { ParcelDetail } from './parcel-detail';

export const metadata = { title: 'Order details' };

async function OrderContent({ reference, demo }: { reference: string; demo: boolean }) {
  const session = demo ? { mode: 'demo' } as const : await getOrderSession();
  if (session.mode === 'demo') return <OrderDetailView reference={reference} />;
  if (session.mode === 'guest') return <AccountNotice feature="orders" destination={`/orders/${encodeURIComponent(reference)}`} demo={false} />;
  if (reference.toUpperCase().startsWith('SCP-')) {
    const parcel = await getParcel(session.supabase, reference);
    if (parcel) return <ParcelDetail parcel={parcel} />;
  }
  const result = await findCustomerOrder(session.supabase, reference);
  if ('error' in result) return <section className="empty-state"><h1>Order details are unavailable</h1><p>Please try again in a moment.</p></section>;
  const logistics = usesDatabaseLogistics();
  if (!result.order) return <OrderDetail order={null} />;
  const fulfillment = await getOrderFulfillment(session.supabase, result.order.reference);
  const events = logistics || fulfillment?.canCheckIn || fulfillment?.parcel ? await getOrderTracking(session.supabase, result.order.reference) : undefined;
  return <OrderDetail order={result.order} events={events} logistics={logistics} fulfillment={fulfillment} />;
}

export default async function OrderDetailPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<{ demo?: string }> }) {
  const [{ reference }, { demo }] = await Promise.all([params, searchParams]);
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><Link href={demo === '1' ? '/orders?demo=1' : '/orders'}>My orders</Link><ChevronRight size={15} /><span aria-current="page">Order details</span></nav>
    <OrderContent reference={reference} demo={demo === '1'} />
  </div>;
}

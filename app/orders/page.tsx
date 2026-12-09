import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { OrdersTable, OrdersView, type OrderView } from './orders-view';
import { AccountNotice } from '../demo-session';
import { getOrderSession } from '../../backend/supabase/server';
import { listCustomerOrders } from '../../backend/orders';
import { getParcels } from '../../backend/fulfillment/service';
import { getOrderItems } from '../../lib/orders';
import { isEligible } from '../../lib/shipping';
import { ConsolidationForm } from './fulfillment-forms';

export const metadata = { title: 'My orders' };

async function OrderContent({ view, demo }: { view: OrderView; demo: boolean }) {
  const session = demo ? { mode: 'demo' } as const : await getOrderSession();
  if (session.mode === 'demo') return <OrdersView view={view} />;
  if (session.mode === 'guest') return <AccountNotice feature={view} destination={`/orders?view=${view}`} demo={false} />;
  const [result, parcels] = await Promise.all([
    listCustomerOrders(session.supabase),
    view === 'parcels' ? getParcels(session.supabase) : [],
  ]);
  if ('error' in result) return <section className="empty-state"><h2>Orders are unavailable</h2><p>Please try again in a moment.</p></section>;
  const eligible = view === 'warehouse' ? result.orders.filter(isEligible).map((order) => ({
    reference: order.reference,
    warehouse: order.warehouse ?? '',
    products: getOrderItems(order).map(({ product }) => product.name).join(', ') || order.reference,
  })) : [];
  return <>
    <OrdersTable view={view} orders={result.orders} parcels={parcels.map((parcel) => ({
      reference: parcel.reference, destination: parcel.destination, weight: parcel.weight, status: parcel.stage.status,
    }))} />
    {eligible.length > 0 && <ConsolidationForm orders={eligible} />}
  </>;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ view?: string; demo?: string }> }) {
  const { view, demo } = await searchParams;
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">My orders</span></nav>
    <div className="page-intro"><h1>My orders</h1><p>Follow purchases from the seller to the warehouse and on to your destination.</p></div>
    <OrderContent view={view === 'warehouse' || view === 'parcels' ? view : 'orders'} demo={demo === '1'} />
  </div>;
}

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { OrdersTable, OrdersView, type OrderView } from './orders-view';
import { AccountNotice } from '../demo-session';
import { getOrderSession } from '../../backend/supabase/server';
import { listCustomerOrders } from '../../backend/orders';

export const metadata = { title: 'My orders' };

async function OrderContent({ view, demo }: { view: OrderView; demo: boolean }) {
  const session = demo ? { mode: 'demo' } as const : await getOrderSession();
  if (session.mode === 'demo') return <OrdersView view={view} />;
  if (session.mode === 'guest') return <AccountNotice feature={view} destination={`/orders?view=${view}`} demo={false} />;
  const result = await listCustomerOrders(session.supabase);
  if ('error' in result) return <section className="empty-state"><h2>Orders are unavailable</h2><p>Please try again in a moment.</p></section>;
  return <OrdersTable view={view} orders={result.orders} />;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ view?: string; demo?: string }> }) {
  const { view, demo } = await searchParams;
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">My orders</span></nav>
    <div className="page-intro"><h1>My orders</h1><p>Follow purchases from the seller to the warehouse and on to your destination.</p></div>
    <OrderContent view={view === 'warehouse' || view === 'parcels' ? view : 'orders'} demo={demo === '1'} />
  </div>;
}

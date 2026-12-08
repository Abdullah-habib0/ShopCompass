import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { OrdersView } from './orders-view';

export const metadata = { title: 'My orders' };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">My orders</span></nav>
    <div className="page-intro"><h1>My orders</h1><p>Follow purchases from the seller to the warehouse and on to your destination.</p></div>
    <OrdersView view={view === 'warehouse' || view === 'parcels' ? view : 'orders'} />
  </div>;
}

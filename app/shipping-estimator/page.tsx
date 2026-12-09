import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { getShippingOrders } from '../../backend/shipping/service';
import { AccountNotice } from '../demo-session';
import { EstimatorForm, ShippingEstimator } from './shipping-estimator';

export const metadata = { title: 'Shipping estimator' };

async function EstimateContent({ order, demo }: { order: string; demo: boolean }) {
  const session = demo ? { mode: 'demo' } as const : await getShippingOrders();
  if (session.mode === 'demo') return <ShippingEstimator reference={order} />;
  if (session.mode === 'guest') return <AccountNotice feature="shipping estimates"
    destination={order ? `/shipping-estimator?order=${encodeURIComponent(order)}` : '/shipping-estimator'} demo={false} />;
  if (session.mode === 'unavailable') return <section className="empty-state"><h2>Warehouse items are unavailable</h2><p>Try again in a moment.</p></section>;
  return <EstimatorForm orders={session.orders} reference={order} hosted />;
}

export default async function ShippingPage({ searchParams }: { searchParams: Promise<{ order?: string; demo?: string }> }) {
  const { order, demo } = await searchParams;
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Shipping estimator</span></nav>
    <div className="page-intro"><h1>Shipping estimator</h1><p>Compare estimated international rates for items that are ready to leave the warehouse.</p></div>
    <EstimateContent order={typeof order === 'string' ? order : ''} demo={demo === '1'} />
  </div>;
}

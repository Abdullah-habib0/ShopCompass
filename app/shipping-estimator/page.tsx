import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { ShippingEstimator } from './shipping-estimator';

export const metadata = { title: 'Shipping estimator' };

export default async function ShippingPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { order } = await searchParams;
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Shipping estimator</span></nav>
    <div className="page-intro"><h1>Shipping estimator</h1><p>Compare sample international rates for items that are ready to leave the warehouse.</p></div>
    <ShippingEstimator reference={typeof order === 'string' ? order : ''} />
  </div>;
}

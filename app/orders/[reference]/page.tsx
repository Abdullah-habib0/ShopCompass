import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { OrderDetailView } from './order-detail-view';

export const metadata = { title: 'Order details' };

export default async function OrderDetailPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><Link href="/orders">My orders</Link><ChevronRight size={15} /><span aria-current="page">Order details</span></nav>
    <OrderDetailView reference={reference} />
  </div>;
}

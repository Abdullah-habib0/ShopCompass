import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { getOrderSession } from '../../backend/supabase/server';
import { CartView } from './cart-view';

export const metadata = { title: 'Cart' };

export default async function CartPage() {
  const session = await getOrderSession();
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Cart</span></nav>
    <div className="page-intro"><h1>Cart</h1><p>Place a demo order to try warehouse check-in and international tracking. No payment is collected.</p></div>
    <CartView signedIn={session.mode === 'signed-in'} />
  </div>;
}

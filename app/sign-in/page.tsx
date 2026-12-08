import Link from 'next/link';
import { ChevronRight, Heart, Package, ShieldCheck, Truck } from 'lucide-react';
import { SignInForm } from './sign-in-form';

export const metadata = { title: 'Sign in' };
const permittedDestinations = ['/favorites', '/orders', '/shipping-estimator'];

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const { next, expired } = await searchParams;
  const destination = typeof next === 'string' && permittedDestinations.some((path) => next === path || next.startsWith(`${path}/`) || next.startsWith(`${path}?`)) ? next : '/';
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Sign in</span></nav>
    <div className="sign-in-layout">
      <SignInForm destination={destination} forceExpired={expired === '1'} />
      <aside className="sign-in-aside"><span className="step-icon"><ShieldCheck size={23} /></span><h2>See your shopping in one place</h2><ul>
        <li><Heart size={19} /> Revisit your saved products.</li><li><Package size={19} /> Check orders and items waiting at the warehouse.</li><li><Truck size={19} /> Track parcels and estimate international shipping.</li>
      </ul></aside>
    </div>
  </div>;
}

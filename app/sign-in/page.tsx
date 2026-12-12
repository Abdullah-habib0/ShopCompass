import Link from 'next/link';
import { ChevronRight, Heart, Package, ShieldCheck, Truck } from 'lucide-react';
import { SignInForm } from './sign-in-form';
import { CustomerSignIn } from './customer-sign-in';
import { signOutCustomer } from './actions';
import { getOrderSession } from '../../backend/supabase/server';
import { safeCustomerDestination } from '../../backend/supabase/navigation';

export const metadata = { title: 'Sign in' };
const permittedDestinations = ['/favorites', '/orders', '/shipping-estimator'];

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string; demo?: string }> }) {
  const { next, expired, demo } = await searchParams;
  const destination = typeof next === 'string' && permittedDestinations.some((path) => next === path || next.startsWith(`${path}/`) || next.startsWith(`${path}?`)) ? next : '/';
  const session = demo === '1' ? { mode: 'demo' } as const : await getOrderSession();
  const customerDestination = safeCustomerDestination(next);
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Sign in</span></nav>
    <div className="sign-in-layout">
      {session.mode === 'demo' ? <SignInForm destination={destination} forceExpired={expired === '1'} /> :
        session.mode === 'signed-in' ? <section className="content-card sign-in-card"><h1>My account</h1><p>You’re signed in to ShopCompass.</p>
          <div className="account-form"><Link className="button primary" href={customerDestination}>{customerDestination === '/orders' ? 'View my orders' : 'Continue'}</Link><form action={signOutCustomer}><button className="button secondary" type="submit">Sign out</button></form></div>
        </section> : <CustomerSignIn destination={customerDestination} expired={expired === '1'} />}
      <aside className="sign-in-aside"><span className="step-icon"><ShieldCheck size={23} /></span><h2>See your shopping in one place</h2><ul>
        <li><Heart size={19} /> Revisit your saved products.</li><li><Package size={19} /> Check orders and items waiting at the warehouse.</li><li><Truck size={19} /> Track parcels and estimate international shipping.</li>
      </ul>
      {session.mode !== 'signed-in' && <section>
        <h2>Test accounts</h2>
        <ul>
          <li><code>customer-a@shopcompass.example</code></li>
          <li><code>customer-b@shopcompass.example</code></li>
        </ul>
        <p>Password for both accounts: <code>test123</code></p>
      </section>}
      </aside>
    </div>
  </div>;
}

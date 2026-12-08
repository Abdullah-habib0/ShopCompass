'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { ChevronDown, Compass, Globe2, Heart, Package, Search, ShieldCheck, ShoppingBag, UserRound, X } from 'lucide-react';
import { categories, sources } from '../lib/catalog';
import { roles, useDemoSession } from './demo-session';
import { AssistantDock } from './assistant/assistant-panel';

export function Brand() {
  return <Link href="/" className="brand" aria-label="ShopCompass home">Sh<Compass aria-hidden="true" strokeWidth={2.6} />pCompass</Link>;
}

function SearchBar({ query = '', source = '' }: { query?: string; source?: string }) {
  return <form className="search-bar" action="/search" role="search">
    <label className="search-source"><select aria-label="Product source" name="source" defaultValue={source}>
      <option value="">All sources</option>{sources.map((value) => <option key={value}>{value}</option>)}
    </select><ChevronDown size={15} /></label>
    <input type="search" aria-label="Search products" placeholder="Search products or paste a product link" name="q" defaultValue={query} />
    <button type="submit" aria-label="Search"><Search size={20} /></button>
  </form>;
}

function SearchFromUrl() {
  const params = useSearchParams();
  return <SearchBar key={params.toString()} query={params.get('q') || ''} source={params.get('source') || ''} />;
}

export function StoreShell({ children }: { children: React.ReactNode }) {
  const { role, selectRole } = useDemoSession();
  const [country, setCountry] = useState('United States');
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setCountry(window.localStorage.getItem('shopcompass-preview-country') || 'United States');
  }, []);

  function closePanel() { dialogRef.current?.close(); }

  return <>
    <a className="skip" href="#main-content">Skip to content</a>
    <header className="site-header">
      <div className="demo-bar"><div className="wrap demo-inner">
        <span><ShieldCheck size={17} /> Demo store: synthetic data</span>
        <div className="roles" role="group" aria-label="Demo customer">
          {roles.map((value) => <button key={value} type="button" onClick={() => selectRole(value)} aria-pressed={role === value}>{value}</button>)}
        </div>
      </div></div>
      <div className="utility"><div className="wrap utility-inner">
        <label><Globe2 size={15} /> <span>Ship to</span> <select aria-label="Ship to country" value={country} onChange={(event) => {
          setCountry(event.target.value);
          window.localStorage.setItem('shopcompass-preview-country', event.target.value);
        }}>{['United States', 'Canada', 'United Kingdom', 'Pakistan', 'Australia'].map((value) => <option key={value}>{value}</option>)}</select></label>
        <span>USD</span><span>English</span><Link href="/help">Help</Link>
      </div></div>
      <div className="wrap main-bar">
        <Brand />
        <Suspense fallback={<SearchBar />}><SearchFromUrl /></Suspense>
        <div className="header-actions"><Link href="/favorites" aria-label="Favorites"><Heart size={20} /><span>Favorites</span></Link><Link href="/orders" aria-label="Orders"><Package size={20} /><span>Orders</span></Link><button onClick={() => dialogRef.current?.showModal()} aria-label="Cart"><ShoppingBag size={20} /><span>Cart</span></button><Link href="/sign-in" aria-label="Account"><UserRound size={20} /><span>Account</span></Link></div>
      </div>
      <nav className="nav" aria-label="Product categories"><div className="wrap nav-inner">
        {categories.map((name) => <Link key={name} href={name === 'Services' ? '/services' : name === 'Shipping' ? '/shipping-estimator' : `/search?category=${name}`}>{name}</Link>)}
      </div></nav>
    </header>
    <main id="main-content">{children}</main>
    <footer id="help" className="footer">
      <div className="wrap footer-top">
        <div><Brand /><p>Shop across borders. Ship together.</p></div>
        <nav aria-label="Footer"><Link href="/help">Help</Link><Link href="/help#shipping-2-1">Shipping</Link><Link href="/help">Policies</Link><Link href="/services">Services</Link><Link href="/#about">Company</Link></nav>
      </div>
      <div className="wrap footer-bottom" id="about"><span id="policies">All products and data are synthetic.</span><Link href="/design-system">Design System</Link></div>
    </footer>
    <AssistantDock />
    <dialog ref={dialogRef} className="store-dialog" aria-labelledby="cart-title">
      <div className="dialog-heading"><h2 id="cart-title">Cart</h2><button type="button" className="icon-button" onClick={closePanel} aria-label="Close cart"><X size={21} /></button></div>
      <p>Checkout is unavailable in this demo storefront.</p>
    </dialog>
  </>;
}

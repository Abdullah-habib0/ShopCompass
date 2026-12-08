'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Compass, Globe2, Heart, MessageCircle, Package, Search, ShieldCheck, ShoppingBag, UserRound, X } from 'lucide-react';
import { categories, sources, trending } from '../lib/catalog';

const roles = ['Guest', 'Test Customer A', 'Test Customer B'] as const;
type Role = typeof roles[number];
type Panel = 'favorites' | 'orders' | 'cart' | 'account' | 'chat';
const links = [
  { name: 'Favorites', panel: 'favorites', Icon: Heart },
  { name: 'Orders', panel: 'orders', Icon: Package },
  { name: 'Cart', panel: 'cart', Icon: ShoppingBag },
  { name: 'Account', panel: 'account', Icon: UserRound },
] as const;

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
  const [role, setRole] = useState<Role>('Guest');
  const [country, setCountry] = useState('United States');
  const [panel, setPanel] = useState<Panel>('account');
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const savedRole = window.localStorage.getItem('shopcompass-preview-role');
    if (roles.some((value) => value === savedRole)) setRole(savedRole as Role);
    setCountry(window.localStorage.getItem('shopcompass-preview-country') || 'United States');
  }, []);

  function selectRole(value: Role) {
    setRole(value);
    window.localStorage.setItem('shopcompass-preview-role', value);
  }

  function openPanel(value: Panel) {
    setPanel(value);
    dialogRef.current?.showModal();
  }

  function closePanel() { dialogRef.current?.close(); }

  useEffect(() => {
    function showFavorites() { openPanel('favorites'); }
    function showChat() { openPanel('chat'); }
    window.addEventListener('shopcompass:favorites', showFavorites);
    window.addEventListener('shopcompass:chat', showChat);
    return () => {
      window.removeEventListener('shopcompass:favorites', showFavorites);
      window.removeEventListener('shopcompass:chat', showChat);
    };
  }, []);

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
        <div className="header-actions">{links.map(({ name, panel: item, Icon }) => <button key={item} onClick={() => openPanel(item)} aria-label={name}><Icon size={20} /><span>{name}</span></button>)}</div>
      </div>
      <nav className="nav" aria-label="Product categories"><div className="wrap nav-inner">
        {categories.map((name) => <Link key={name} href={name === 'Services' ? '/services' : name === 'Shipping' ? '/#shipping' : `/search?category=${name}`}>{name}</Link>)}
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
    <button className="chat-button" type="button" onClick={() => openPanel('chat')} aria-label="Open shopping assistant"><MessageCircle size={21} /><span>Ask ShopCompass</span></button>
    <dialog ref={dialogRef} className={panel === 'chat' ? 'store-dialog chat-dialog' : 'store-dialog'} aria-labelledby="panel-title">
      <div className="dialog-heading"><h2 id="panel-title">{panel === 'chat' ? 'Ask ShopCompass' : links.find((link) => link.panel === panel)?.name}</h2><button type="button" className="icon-button" onClick={closePanel} aria-label="Close"><X size={21} /></button></div>
      {panel === 'account' && <><p>Viewing the storefront as <strong>{role}</strong>.</p><div className="account-roles">{roles.map((value) => <button key={value} className="button secondary" aria-pressed={value === role} onClick={() => selectRole(value)}>{value}</button>)}</div></>}
      {panel === 'favorites' && (role === 'Guest' ? <p>Choose a test customer in the demo bar to view their sample favorites.</p> : <ul className="saved-list">{(role === 'Test Customer A' ? trending.slice(0, 2) : trending.slice(3, 5)).map((item) => <li key={item.id}><Link href={`/products/${item.id}`} onClick={closePanel}>{item.name}</Link></li>)}</ul>)}
      {panel === 'orders' && <p>Order, warehouse and parcel pages will be available in the next storefront phase.</p>}
      {panel === 'cart' && <p>Checkout is unavailable in this demo storefront.</p>}
      {panel === 'chat' && <><p>The shopping assistant will be connected in a later phase. For now, explore these storefront tools.</p><div className="chat-links"><Link href="/search" onClick={closePanel}>Browse products <ArrowRight size={16} /></Link><Link href="/#shipping" onClick={closePanel}>Shipping information <ArrowRight size={16} /></Link></div></>}
    </dialog>
  </>;
}

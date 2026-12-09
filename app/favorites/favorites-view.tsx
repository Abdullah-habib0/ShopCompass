'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Heart, HeartOff } from 'lucide-react';
import { money } from '../../lib/catalog';
import { getFavorites, readRemovedFavorites, writeRemovedFavorites } from '../../lib/favorites';
import { AccountNotice, useDemoSession, type DemoCustomer } from '../demo-session';
import { ProductCard } from '../product-card';

function SavedProducts({ customer }: { customer: DemoCustomer }) {
  const [removed, setRemoved] = useState<string[]>([]);
  const [lastRemoved, setLastRemoved] = useState<{ id: string; name: string }>();
  useEffect(() => { setRemoved(readRemovedFavorites(customer)); }, [customer]);
  const saved = getFavorites(customer, removed);

  function saveRemoved(next: string[]) {
    setRemoved(next);
    writeRemovedFavorites(customer, next);
  }

  return <>
    <p className="account-subtitle">{customer} · {saved.length} saved {saved.length === 1 ? 'product' : 'products'}</p>
    {lastRemoved && <div className="favorite-notice"><span role="status">Removed {lastRemoved.name} from this demo list.</span><button type="button" className="text-link" onClick={() => {
      saveRemoved(removed.filter((id) => id !== lastRemoved.id));
      setLastRemoved(undefined);
    }}>Undo</button></div>}
    {saved.length ? <div className="product-grid">{saved.map(({ item, priceChange }) => <ProductCard key={item.id} item={item}
      favoriteAction={<button className="favorite-button saved-heart" type="button" aria-label={`Remove ${item.name} from favorites`} onClick={() => {
        saveRemoved([...removed, item.id]);
        setLastRemoved({ id: item.id, name: item.name });
      }}><Heart size={18} fill="currentColor" /></button>}
      extra={priceChange && <span className={`price-change ${priceChange < 0 ? 'down' : 'up'}`}>{priceChange < 0 ? <ArrowDown size={14} /> : <ArrowUp size={14} />}{money(Math.abs(priceChange))} {priceChange < 0 ? 'less' : 'more'}</span>} />)}</div> :
      <section className="empty-state"><HeartOff size={29} /><h2>No saved products</h2><p>Products you save will appear here.</p><Link className="button secondary" href="/search">Browse products</Link></section>}
  </>;
}

export function FavoritesView() {
  const { role, ready, expired } = useDemoSession();
  if (!ready) return <p role="status">Loading demo favorites…</p>;
  if (role === 'Guest') return <AccountNotice feature="favorites" destination="/favorites?demo=1" expired={expired} />;
  return <SavedProducts key={role} customer={role} />;
}

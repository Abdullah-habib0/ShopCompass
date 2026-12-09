import Link from 'next/link';
import { ChevronRight, HeartOff } from 'lucide-react';
import { getCustomerFavorites } from '../../backend/favorites/service';
import { AccountNotice } from '../demo-session';
import { ProductCard } from '../product-card';
import { FavoriteToggle } from './favorite-toggle';
import { FavoritesView } from './favorites-view';

export const metadata = { title: 'Favorites' };

async function FavoritesContent({ demo }: { demo: boolean }) {
  const favorites = demo ? { mode: 'demo' } as const : await getCustomerFavorites();
  if (favorites.mode === 'demo') return <FavoritesView />;
  if (favorites.mode === 'guest') return <AccountNotice feature="favorites" destination="/favorites" demo={false} />;
  if (favorites.mode === 'unavailable') return <section className="empty-state"><h2>Favorites are unavailable</h2><p>Try again in a moment.</p></section>;
  if (!favorites.products.length) return <section className="empty-state"><HeartOff size={29} /><h2>No saved products</h2><p>Save a product from its detail page to see it here.</p><Link className="button secondary" href="/search">Browse products</Link></section>;
  return <div className="product-grid">{favorites.products.map((item) => <ProductCard key={item.id} item={item}
    favoriteAction={<FavoriteToggle id={item.id} name={item.name} saved compact />} />)}</div>;
}

export default async function FavoritesPage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  const { demo } = await searchParams;
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Favorites</span></nav>
    <div className="page-intro"><h1>Favorites</h1><p>Revisit saved products and check price and availability changes.</p></div>
    <FavoritesContent demo={demo === '1'} />
  </div>;
}

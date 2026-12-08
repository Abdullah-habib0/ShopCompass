import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { FavoritesView } from './favorites-view';

export const metadata = { title: 'Favorites' };

export default function FavoritesPage() {
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Favorites</span></nav>
    <div className="page-intro"><h1>Favorites</h1><p>Revisit saved products and check price and availability changes.</p></div>
    <FavoritesView />
  </div>;
}

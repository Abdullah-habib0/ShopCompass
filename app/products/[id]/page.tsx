import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { catalog } from '../../../lib/catalog';
import { getCatalogProduct, getRelatedProducts, usesDatabaseCatalog } from '../../../backend/catalog/service';
import { CatalogUnavailable } from '../../catalog-unavailable';
import { FavoriteToggle } from '../../favorites/favorite-toggle';
import { getProductFavorite, usesDatabaseFavorites } from '../../../backend/favorites/service';
import { ProductCard } from '../../product-card';
import { ProductDetail } from './product-detail';

export function generateStaticParams() { return usesDatabaseCatalog() || usesDatabaseFavorites() ? [] : catalog.map(({ id }) => ({ id })); }

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await getCatalogProduct(id);
  if (item === undefined) return <div className="wrap detail-page"><CatalogUnavailable /></div>;
  if (!item) notFound();
  const [related, favorite] = await Promise.all([getRelatedProducts(item), getProductFavorite(item.id)]);
  const favoriteAction = favorite.mode === 'signed-in' ? <FavoriteToggle id={item.id} name={item.name} saved={favorite.saved} /> :
    favorite.mode === 'guest' ? <Link className="button secondary" href={`/sign-in?next=${encodeURIComponent(`/products/${item.id}`)}`}>Sign in to save</Link> :
    favorite.mode === 'unavailable' ? <span className="product-meta">Favorites are temporarily unavailable</span> : undefined;

  return <div className="wrap detail-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><Link href={`/search?category=${item.category}`}>{item.category}</Link><ChevronRight size={15} /><span aria-current="page">{item.name}</span></nav>
    <ProductDetail key={item.id} item={item} favoriteAction={favoriteAction} />
    {related && related.length > 0 && <section className="home-section" aria-labelledby="related-heading"><div className="section-heading"><h2 id="related-heading">Shoppers also viewed</h2></div><div className="product-grid">{related.map((product) => <ProductCard key={product.id} item={product} />)}</div></section>}
  </div>;
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, Star } from 'lucide-react';
import { catalog, money, photo, soldCount } from '../../../lib/catalog';
import { StockChip } from '../../product-card';

export function generateStaticParams() { return catalog.map(({ id }) => ({ id })); }

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = catalog.find((product) => product.id === id);
  if (!item) notFound();

  return <div className="wrap detail-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><Link href={`/search?category=${item.category}`}>{item.category}</Link><ChevronRight size={15} /><span aria-current="page">{item.name}</span></nav>
    <div className="detail-grid">
      <img src={photo(item.image)} width={384} height={384} alt={item.name} />
      <div className="detail-copy">
        <span className="source-badge">{item.source}</span>
        <h1>{item.name}</h1>
        <p className="product-meta"><Star size={15} aria-hidden="true" /> {item.rating.toFixed(1)} · {soldCount(item.sold)} sold</p>
        <div className="prices"><strong>{money(item.price)}</strong>{item.original && <del>{money(item.original)}</del>}<span>USD</span></div>
        <StockChip stock={item.stock} />
        <h2>Shipping &amp; warehouse</h2>
        <p>Marketplace items go to the ShopCompass warehouse before international dispatch. International shipping is estimated separately using the package measurements and destination.</p>
        <Link className="text-link" href="/#shipping">Shipping information</Link>
      </div>
    </div>
  </div>;
}

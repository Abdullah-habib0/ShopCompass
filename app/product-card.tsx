import Link from 'next/link';
import { Check, Clock3, Star, X } from 'lucide-react';
import { money, photo, soldCount, type Product, type Stock } from '../lib/catalog';
import { FavoriteButton } from './ui-controls';

export function StockChip({ stock }: { stock: Stock }) {
  const Icon = stock === 'In stock' ? Check : stock === 'Low stock' ? Clock3 : X;
  return <span className={`stock-chip ${stock.toLowerCase().replaceAll(' ', '-')}`}><Icon size={14} aria-hidden="true" />{stock}</span>;
}

export function ProductCard({ item, favoriteAction = <FavoriteButton />, extra }: { item: Product; favoriteAction?: React.ReactNode; extra?: React.ReactNode }) {
  const href = `/products/${item.id}`;
  return <article className="product-card">
    <div className="product-image">
      <Link href={href} tabIndex={-1} aria-hidden="true"><img loading="lazy" src={photo(item.image)} alt="" width={384} height={384} /></Link>
      {favoriteAction}
      {item.original && <span className="sale-badge">−{Math.round((1 - item.price / item.original) * 100)}%</span>}
    </div>
    <div className="product-copy">
      <span className="source-badge">{item.source}</span>
      <h3><Link href={href}>{item.name}</Link></h3>
      {item.option && <span className="product-meta">{item.option.label}</span>}
      <div className="prices"><strong>{money(item.price)}</strong>{item.original && <del>{money(item.original)}</del>}<span>USD</span></div>
      <p className="product-meta"><Star size={13} aria-hidden="true" /> {item.rating.toFixed(1)} <span aria-hidden="true">·</span> {soldCount(item.sold)} sold</p>
      {extra}
      <StockChip stock={item.stock} />
    </div>
  </article>;
}

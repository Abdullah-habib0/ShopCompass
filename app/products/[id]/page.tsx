import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { catalog } from '../../../lib/catalog';
import { ProductCard } from '../../product-card';
import { ProductDetail } from './product-detail';

export function generateStaticParams() { return catalog.map(({ id }) => ({ id })); }

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = catalog.find((product) => product.id === id);
  if (!item) notFound();
  const related = [item.category, ...new Set(catalog.map((product) => product.category).filter((category) => category !== item.category))]
    .flatMap((category) => catalog.filter((product) => product.category === category && product.id !== item.id && !product.marketplace))
    .slice(0, 5);

  return <div className="wrap detail-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><Link href={`/search?category=${item.category}`}>{item.category}</Link><ChevronRight size={15} /><span aria-current="page">{item.name}</span></nav>
    <ProductDetail key={item.id} item={item} />
    <section className="home-section" aria-labelledby="related-heading"><div className="section-heading"><h2 id="related-heading">Shoppers also viewed</h2></div><div className="product-grid">{related.map((product) => <ProductCard key={product.id} item={product} />)}</div></section>
  </div>;
}

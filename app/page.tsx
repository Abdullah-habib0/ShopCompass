import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowRight, Camera, ClipboardCheck, Layers3, PackageCheck, ScanSearch, ShieldCheck, ShoppingBag, Truck } from 'lucide-react';
import { categories, photo } from '../lib/catalog';
import { getCatalogTrending, usesDatabaseCatalog } from '../backend/catalog/service';
import { CatalogUnavailable } from './catalog-unavailable';
import { ProductCard } from './product-card';

const steps = [
  { title: 'Find', description: 'Browse products across overseas marketplaces.', Icon: ScanSearch },
  { title: 'We buy', description: 'We place the order with the seller and receive it for you.', Icon: ShoppingBag },
  { title: 'We inspect & store', description: 'Review inspection photos while your items wait at our warehouse.', Icon: ClipboardCheck },
  { title: 'One parcel ships', description: 'Send your purchases together in a single international parcel.', Icon: PackageCheck },
];
const services = [
  { title: 'Photo inspection', description: 'See detailed photos before shipping.', Icon: Camera },
  { title: 'Extra packaging', description: 'Add protection for fragile items.', Icon: ShieldCheck },
  { title: 'Consolidation', description: 'Send purchases together in one parcel.', Icon: Layers3 },
];

export default async function HomePage() {
  if (usesDatabaseCatalog()) await connection();
  const trending = await getCatalogTrending();
  return <div className="wrap home">
    <section className="hero">
      <div className="hero-copy">
        <h1>Shop overseas.<br />Ship in one parcel.</h1>
        <p>Discover finds from overseas marketplaces. We buy, inspect and bring them together for international delivery.</p>
        <div className="hero-actions"><Link className="button primary" href="/search">Explore products <ArrowRight size={18} /></Link><Link className="text-link" href="#how-it-works">How it works</Link></div>
      </div>
      <img src="/media/hero.webp" alt="Sneakers, a mechanical keyboard and travel accessories beside an open shipping carton" width={1300} height={800} fetchPriority="high" />
    </section>
    <section className="home-section" aria-labelledby="category-heading">
      <div className="section-heading"><h2 id="category-heading">Shop by category</h2><Link className="text-link" href="/search">All products <ArrowRight size={16} /></Link></div>
      <div className="category-grid">{categories.map((name, index) => <Link className="category-card" key={name} href={index === 6 ? '/services' : index === 7 ? '#shipping' : `/search?category=${name}`}>
        <img src={photo(index)} alt="" width={384} height={384} /><span>{name}</span>
      </Link>)}</div>
    </section>
    <section className="home-section how-it-works" id="how-it-works" aria-labelledby="steps-heading">
      <h2 id="steps-heading">How it works</h2>
      <div className="steps-grid">{steps.map(({ title, description, Icon }) => <div className="step" key={title}><span className="step-icon"><Icon size={22} /></span><div><h3>{title}</h3><p>{description}</p></div></div>)}</div>
    </section>
    <section className="home-section" aria-labelledby="trending-heading">
      <div className="section-heading"><h2 id="trending-heading">Trending products</h2><Link className="text-link" href="/search">Shop all <ArrowRight size={16} /></Link></div>
      {trending ? <div className="product-grid">{trending.map((item) => <ProductCard key={item.id} item={item} />)}</div> : <CatalogUnavailable />}
    </section>
    <section id="services" className="home-section service-strip" aria-labelledby="service-heading">
      <div className="section-heading"><h2 id="service-heading">Warehouse services</h2><Link className="text-link" href="/services">Explore services <ArrowRight size={16} /></Link></div>
      <div className="service-grid">{services.map(({ title, description, Icon }) => <div className="service" key={title}><Icon size={23} /><div><h3>{title}</h3><p>{description}</p></div></div>)}</div>
    </section>
    <section id="shipping" className="home-section shipping-teaser" aria-labelledby="shipping-heading">
      <span className="shipping-teaser-icon"><Truck size={24} aria-hidden="true" /></span>
      <div><h2 id="shipping-heading">Estimate your shipping</h2><p>International shipping depends on the destination and the weight and dimensions of your parcel. Product prices are shown separately in USD.</p></div>
      <Link href="/shipping-estimator" className="button">Get a shipping estimate <ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  </div>;
}

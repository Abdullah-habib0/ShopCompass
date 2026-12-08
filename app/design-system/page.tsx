import Link from 'next/link';
import { AlertTriangle, Camera, CheckCircle2, ChevronRight, ClipboardCheck, Clock3, Package, PackageCheck, ShoppingBag, Truck } from 'lucide-react';
import { trending } from '../../lib/catalog';
import { ProductCard, StockChip } from '../product-card';
import { ToastExample } from '../ui-controls';

export const metadata = { title: 'Design System' };
const colors = [
  ['Paper', '#F7F5F0'], ['Surface', '#FFFFFF'], ['Ink', '#17212B'], ['Muted text', '#536370'], ['Border', '#E1DCD2'],
  ['Demo evergreen', '#182821'], ['Warehouse evergreen', '#203A30'], ['Pine', '#234436'], ['Marketplace charcoal', '#353B31'],
  ['Tobacco', '#603C23'], ['Stock charcoal', '#46433D'], ['Switcher', '#35483D'], ['Warm ivory', '#FCF5E9'],
  ['Teal', '#0B5D5E'], ['Coral', '#FF5A36'],
];
const statuses = [
  ['Ordered', ShoppingBag, 'info'], ['Purchased', CheckCircle2, 'success'], ['In warehouse', Package, 'success'],
  ['Inspecting', Camera, 'info'], ['Parcel packed', PackageCheck, 'success'], ['Shipped', Truck, 'info'],
  ['In customs', Clock3, 'warning'], ['Delivered', CheckCircle2, 'success'], ['Issue', AlertTriangle, 'error'],
] as const;

export default function DesignSystemPage() {
  return <div className="wrap system-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Design System</span></nav>
    <h1>Design System</h1>
    <Link href="/assistant" className="text-link">Preview shopping assistant states</Link>
    <section className="system-section"><h2>Colors</h2><div className="swatches">{colors.map(([name, color]) => <div className="swatch" key={name}><span className="swatch-color" style={{ backgroundColor: color }} /><strong>{name}</strong><code>{color}</code></div>)}</div></section>
    <section className="system-section"><h2>Typography</h2><div className="type-samples">
      <div><strong className="sample-title">Shop overseas. Ship in one parcel.</strong><p>Bricolage Grotesque · headings</p></div>
      <div><strong>Warehouse services and shipping information</strong><p>Inter · body and interface</p></div>
      <div><code>SC-2026-10482 / SCX00845217</code><p>IBM Plex Mono · references and tracking IDs</p></div>
    </div></section>
    <section className="system-section"><h2>Controls</h2>
      <div className="sample-controls"><Link href="/search" className="button primary">Explore products</Link><Link href="/search?q=keyboard" className="button secondary">Search keyboards</Link><Link href="/#shipping" className="text-link">Shipping information</Link><ToastExample /></div>
      <div className="sample-controls"><input aria-label="Example input" placeholder="Search products" type="search" /><select aria-label="Example source"><option>All sources</option><option>Lotus Market</option></select></div>
      <div className="sample-controls"><nav className="sample-tabs" aria-label="Sample navigation tabs"><Link href="#catalog-samples" aria-current="location">Catalog</Link><Link href="#order-status">Orders</Link></nav><span className="filter-example">Electronics</span><Link href="/search?q=keyboard&page=2" className="button secondary">Page 2</Link></div>
    </section>
    <section className="system-section" id="catalog-samples"><h2>Product cards and stock</h2>
      <div className="sample-controls"><span className="source-badge">Harbor Bazaar</span><StockChip stock="In stock" /><StockChip stock="Low stock" /><StockChip stock="Out of stock" /></div>
      <div className="system-products"><ProductCard item={trending[0]} /><article className="product-card skeleton" aria-label="Loading state example"><div /><span /><span /><span /></article></div>
    </section>
    <section className="system-section" id="order-status"><h2>Order status</h2><div className="sample-controls">{statuses.map(([label, Icon, tone]) => <span className={`order-status ${tone}`} key={label}><Icon size={15} aria-hidden="true" />{label}</span>)}</div></section>
    <section className="system-section"><h2>Tracking timeline</h2><ol className="timeline">
      {[
        ['Parcel dispatched', 'Dec 8, 2026 · 14:20', Truck],
        ['Parcel packed', 'Dec 7, 2026 · 11:45', PackageCheck],
        ['Inspection complete', 'Dec 6, 2026 · 08:30', ClipboardCheck],
      ].map(([label, date, Icon]) => {
        const EventIcon = Icon as typeof Truck;
        return <li key={String(label)}><span className="timeline-icon"><EventIcon size={18} /></span><div><strong>{String(label)}</strong><span className="demo-event">Demo event</span><p>{String(date)}</p></div></li>;
      })}
    </ol></section>
  </div>;
}

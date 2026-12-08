import Link from 'next/link';
import { ArrowRight, Camera, ChevronRight, Focus, Layers3, PackageCheck, ScanLine } from 'lucide-react';
import { money } from '../../lib/catalog';
import { services } from '../../lib/services';

export const metadata = { title: 'Warehouse services' };
const icons = [Camera, ScanLine, PackageCheck, Layers3, Focus];
const faq = [
  ['When can I request a service?', 'Inspection and reshoots are available while the item is at the warehouse. Packaging and consolidation take place before international dispatch.'],
  ['Can I combine items from different marketplaces?', 'Eligible items can share one parcel if they are ready in the same warehouse. Item restrictions and the final carton size can affect available shipping options.'],
  ['What does an inspection cover?', 'The warehouse records the item’s visible condition and details. A visual inspection does not certify authenticity, test electronics, or uncover hidden defects.'],
] as const;

export default function ServicesPage() {
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Warehouse services</span></nav>
    <div className="page-intro"><h1>Warehouse services</h1><p>Check what arrived, protect fragile finds, and send eligible items together.</p></div>
    <div className="service-cards">{services.map((service, index) => {
      const Icon = icons[index];
      return <article className="content-card service-card" id={service.id} key={service.id}>
        <div className="service-card-top"><span className="step-icon"><Icon size={22} /></span><strong>{money(service.price)} <small>USD</small></strong></div>
        <h2>{service.name}</h2><p>{service.description}</p><dl><dt>What you get</dt><dd>{service.includes}</dd></dl>
      </article>;
    })}</div>
    <section className="service-strip service-comparison"><h2>Choose by warehouse stage</h2><dl className="service-grid">
      <div><dt>When an item arrives</dt><dd>Inspection photos, extra photos, or a reshoot</dd></div>
      <div><dt>Before a fragile item ships</dt><dd>Reinforced packaging</dd></div>
      <div><dt>When multiple items are ready</dt><dd>Parcel consolidation</dd></div>
    </dl></section>
    <section className="content-card service-faq"><h2>Frequently asked questions</h2>
      {faq.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      <Link href="/#shipping" className="text-link">Shipping information <ArrowRight size={16} /></Link>
    </section>
  </div>;
}

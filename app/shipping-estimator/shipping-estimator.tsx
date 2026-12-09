'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Package, Truck } from 'lucide-react';
import { money } from '../../lib/catalog';
import { getOrderItems, getOrders, type DemoOrder } from '../../lib/orders';
import { destinations, estimateShipping, isDestination, isEligible } from '../../lib/shipping';
import { AccountNotice, useDemoSession } from '../demo-session';
import { OrderStatus } from '../order-ui';
import { estimateCustomerShipping } from './actions';

export function EstimatorForm({ orders, reference, hosted = false }: { orders: DemoOrder[]; reference: string; hosted?: boolean }) {
  const [error, setError] = useState('');
  const [quote, setQuote] = useState<ReturnType<typeof estimateShipping>>();
  const [lineIndex, setLineIndex] = useState(0);
  const [pending, setPending] = useState(false);
  const warehouse = orders.filter((item) => item.warehouse);
  const requestedOrder = orders.find((item) => item.reference === reference);
  const eligible = warehouse.filter(isEligible);
  const ineligibleRequest = Boolean(reference && (!requestedOrder || !isEligible(requestedOrder)));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setQuote(undefined);
    setError('');
    setLineIndex(0);
    if (hosted) {
      setPending(true);
      try {
        const result = await estimateCustomerShipping(fields);
        if ('quote' in result) setQuote(result.quote);
        else setError(result.error);
      } catch {
        setError('Shipping estimates are unavailable right now.');
      } finally {
        setPending(false);
      }
      return;
    }
    const destination = String(fields.get('destination') || '');
    const references = fields.getAll('order');
    const selected = eligible.filter((item) => references.includes(item.reference));
    if (!isDestination(destination)) { setError('Select a destination country to get an estimate.'); return; }
    if (!selected.length) { setError('Select at least one eligible warehouse item.'); return; }
    if (new Set(selected.map((order) => order.warehouse)).size > 1) { setError('Choose items from the same warehouse.'); return; }
    setQuote(estimateShipping(selected, destination));
  }

  if (!eligible.length) return <section className="empty-state"><Package size={28} /><h2>No items eligible for an estimate</h2><p>Items must have completed warehouse check-in and have package measurements.</p><Link className="button secondary" href={hosted ? '/orders?view=warehouse' : '/orders?view=warehouse&demo=1'}>View warehouse</Link></section>;

  return <div className="shipping-layout">
    <form className="content-card shipping-form" onSubmit={submit} onChange={() => { setQuote(undefined); setError(''); }}>
      {ineligibleRequest && <p className="notice-banner" role="status">This order is unavailable for a shipping estimate. Choose an eligible warehouse item below.</p>}
      <fieldset disabled={pending}><legend>Warehouse items</legend>
        {warehouse.map((item) => <label className="shipping-item" key={item.reference}><input type="checkbox" name="order" value={item.reference} defaultChecked={reference === item.reference && isEligible(item)} disabled={!isEligible(item)} />
          <span><strong>{getOrderItems(item).map(({ product }) => product.name).join(', ')}</strong><small><code>{item.reference}</code> · {item.weight.toFixed(2)} kg</small>{!isEligible(item) && <small>Awaiting warehouse inspection</small>}</span><OrderStatus status={item.status} />
        </label>)}
      </fieldset>
      <label className="field">Destination country<select name="destination" defaultValue="" disabled={pending} aria-invalid={error.includes('destination') || undefined} aria-describedby={error ? 'shipping-error' : undefined}><option value="">Select destination</option>{Object.keys(destinations).map((destination) => <option key={destination}>{destination}</option>)}</select></label>
      {error && <p className="field-error" id="shipping-error" role="alert">{error}</p>}
      <button className="button primary" type="submit" disabled={pending}>{pending ? 'Getting estimate…' : 'Get estimate'}</button>
    </form>
    <section className="content-card quote-card" aria-live="polite">
      <div className="quote-title"><h2><Truck size={20} /> Shipping options</h2><span className="source-badge">Estimated rates</span></div>
      {!quote ? <p>Select warehouse items and a destination to compare delivery windows and prices.</p> : <>
        <p>{quote.destination} · {quote.billableWeight.toFixed(1)} kg billable weight</p>
        <table><thead><tr><th>Shipping line</th><th>Delivery window</th><th>Price</th></tr></thead><tbody>{quote.lines.map((line, index) => <tr key={line.name}><td><label><input type="radio" name="shipping-line" checked={lineIndex === index} onChange={() => setLineIndex(index)} /> {line.name}</label></td><td>{line.eta}</td><td>{money(line.price)} USD</td></tr>)}</tbody></table>
        <div className="quote-total"><strong>Estimated total</strong><strong>{money(quote.lines[lineIndex].price)} USD</strong></div><p>Import duties and taxes are separate.</p>
      </>}
    </section>
  </div>;
}

export function ShippingEstimator({ reference }: { reference: string }) {
  const { ready, role, expired } = useDemoSession();
  if (!ready) return <p role="status">Loading warehouse items…</p>;
  if (role === 'Guest') return <AccountNotice feature="shipping estimates" destination={reference ? `/shipping-estimator?demo=1&order=${encodeURIComponent(reference)}` : '/shipping-estimator?demo=1'} expired={expired} />;
  return <EstimatorForm key={`${role}:${reference}`} orders={getOrders(role)} reference={reference} />;
}

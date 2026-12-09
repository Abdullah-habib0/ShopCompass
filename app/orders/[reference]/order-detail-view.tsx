'use client';

import Link from 'next/link';
import { Package, Truck } from 'lucide-react';
import { money, photo } from '../../../lib/catalog';
import { getOrder, getOrderItems, getTrackingEvents, orderDate, type DemoOrder } from '../../../lib/orders';
import { AccountNotice, useDemoSession } from '../../demo-session';
import { OrderStatus, TrackingTimeline } from '../../order-ui';

export function OrderDetailView({ reference }: { reference: string }) {
  const { role, ready, expired } = useDemoSession();
  if (!ready) return <p role="status">Loading demo order…</p>;
  if (role === 'Guest') return <AccountNotice feature="orders" destination={`/orders/${encodeURIComponent(reference)}?demo=1`} expired={expired} />;
  const order = getOrder(role, reference);
  return <OrderDetail order={order} demo />;
}

export function OrderDetail({ order, demo = false }: { order: DemoOrder | null | undefined; demo?: boolean }) {
  if (!order) return <section className="empty-state"><h1>Order unavailable</h1><p>Check the reference or choose an order from your account.</p><Link className="button secondary" href={demo ? '/orders?demo=1' : '/orders'}>My orders</Link></section>;
  const items = getOrderItems(order);
  return <>
    <div className="page-intro order-heading"><div><h1>Order <code>{order.reference}</code></h1><p>Ordered {orderDate(order.date)}{order.parcel && <> · Parcel <code>{order.parcel.reference}</code></>}</p></div><OrderStatus status={order.status} /></div>
    <div className="tracking-layout">
      <div className="tracking-main">
        <section className="content-card tracking-items"><h2>Items in this order</h2>{items.length ? <ul>{items.map(({ product, quantity }) => <li key={product.id}><img src={photo(product.image)} width={52} height={52} alt="" /><div><Link href={`/products/${product.id}`}>{product.name}</Link><p>Quantity {quantity} · {product.source}</p></div>{demo && <strong>{money(product.price * quantity)}</strong>}</li>)}</ul> : <p>Item details are unavailable.</p>}</section>
        <section className="content-card tracking-events"><h2>Tracking history</h2>{demo ? <TrackingTimeline events={getTrackingEvents(order)} /> : <p>No carrier events are available yet.</p>}</section>
      </div>
      <aside className="tracking-side">
        <section className="content-card"><h2><Package size={21} /> Package details</h2><dl className="spec-list">
          <dt>Weight</dt><dd>{order.weight.toFixed(2)} kg</dd><dt>Dimensions</dt><dd>{order.dimensions.join(' × ')} cm</dd>
          {order.parcel && <><dt>Destination</dt><dd>{order.parcel.destination}</dd></>}
          {order.warehouse && <><dt>Warehouse</dt><dd>{order.warehouse}</dd></>}
        </dl></section>
        {demo && <section className="content-card"><h2><Truck size={21} /> Shipping estimate</h2><p>Demo estimates are available for items ready to ship from the warehouse.</p><Link href={`/shipping-estimator?order=${order.reference}`} className="button secondary">Estimate shipping</Link></section>}
      </aside>
    </div>
  </>;
}

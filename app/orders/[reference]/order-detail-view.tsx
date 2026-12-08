'use client';

import Link from 'next/link';
import { getOrder, orderDate } from '../../../lib/orders';
import { AccountNotice, useDemoSession } from '../../demo-session';
import { OrderStatus } from '../../order-ui';

export function OrderDetailView({ reference }: { reference: string }) {
  const { role, ready, expired } = useDemoSession();
  if (!ready) return <p role="status">Loading demo order…</p>;
  if (role === 'Guest') return <AccountNotice feature="orders" destination={`/orders/${reference}`} expired={expired} />;
  const order = getOrder(role, reference);
  if (!order) return <section className="empty-state"><h1>Order unavailable</h1><p>Check the reference or choose an order from your account.</p><Link className="button secondary" href="/orders">My orders</Link></section>;
  return <section className="content-card"><div className="section-heading"><h1>Order <code>{order.reference}</code></h1><OrderStatus status={order.status} /></div><p>Ordered {orderDate(order.date)}</p></section>;
}

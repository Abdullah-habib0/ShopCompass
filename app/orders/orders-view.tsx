'use client';

import Link from 'next/link';
import { ArrowRight, Package } from 'lucide-react';
import { photo } from '../../lib/catalog';
import { getOrderItems, getOrders, orderDate, type DemoOrder } from '../../lib/orders';
import { AccountNotice, useDemoSession } from '../demo-session';
import { OrderStatus } from '../order-ui';

const views = ['orders', 'warehouse', 'parcels'] as const;
export type OrderView = typeof views[number];
type ParcelSummary = { reference: string; destination: string; weight: number; status: DemoOrder['status'] };

export function OrdersView({ view }: { view: OrderView }) {
  const { ready, role, expired } = useDemoSession();
  if (!ready) return <p role="status">Loading demo orders…</p>;
  if (role === 'Guest') return <AccountNotice feature={view} destination={`/orders?view=${view}&demo=1`} expired={expired} />;
  return <OrdersTable view={view} orders={getOrders(role)} demo />;
}

export function OrdersTable({ view, orders, demo = false, parcels = [] }: { view: OrderView; orders: DemoOrder[]; demo?: boolean; parcels?: ParcelSummary[] }) {
  const rows = orders.filter((order) => view === 'orders' || (view === 'warehouse'
    ? order.warehouse && (demo || order.status === 'In warehouse' || order.status === 'Inspecting')
    : order.parcel));

  return <section className="orders-panel">
    <nav className="page-tabs" aria-label="Order views">{views.map((name) => <Link key={name} href={`/orders?view=${name}${demo ? '&demo=1' : ''}`} aria-current={view === name ? 'page' : undefined}>{name[0].toUpperCase() + name.slice(1)}</Link>)}</nav>
    {!rows.length && !parcels.length ? <div className="empty-state"><Package size={28} /><h2>{view === 'parcels' ? 'No parcels yet' : view === 'warehouse' ? 'No items at the warehouse' : 'No orders yet'}</h2><p>{view === 'parcels' ? 'Packed parcels will appear here.' : view === 'warehouse' ? 'Items will appear here when the warehouse checks them in.' : 'Orders will appear here after purchase.'}</p></div> :
      <table className="orders-table">
        <caption className="sr-only">{view} for your account</caption>
        <thead><tr><th>{view === 'parcels' ? 'Parcel' : 'Order'}</th><th>{view === 'parcels' ? 'Destination' : 'Items'}</th><th>Status</th><th>{view === 'parcels' ? 'Weight' : 'Date'}</th><th><span className="sr-only">Tracking</span></th></tr></thead>
        <tbody>{parcels.map((parcel) => <tr key={parcel.reference}>
          <td data-label="Parcel"><code>{parcel.reference}</code></td><td data-label="Destination">{parcel.destination}</td>
          <td data-label="Status"><OrderStatus status={parcel.status} /></td><td data-label="Weight">{parcel.weight.toFixed(2)} kg</td>
          <td><Link className="text-link" href={`/orders/${parcel.reference}`} aria-label={`Track ${parcel.reference}`}>Track <ArrowRight size={15} /></Link></td>
        </tr>)}{rows.map((order) => {
          const items = getOrderItems(order);
          return <tr key={order.reference}>
            <td data-label={view === 'parcels' ? 'Parcel' : 'Order'}><code>{view === 'parcels' ? order.parcel?.reference : order.reference}</code></td>
            <td data-label={view === 'parcels' ? 'Destination' : 'Items'}>{view === 'parcels' ? order.parcel?.destination : <div className="order-item-summary">
              {items[0] && <img src={photo(items[0].product.image)} alt="" width={48} height={48} />}
              <div><strong>{items[0]?.product.name ?? 'Item details unavailable'}</strong>{items.length > 1 && <small>+ {items.length - 1} more {items.length === 2 ? 'product' : 'products'}</small>}{view === 'warehouse' && <small>{order.warehouse} · {order.weight.toFixed(2)} kg</small>}</div>
            </div>}</td>
            <td data-label="Status"><OrderStatus status={order.status} /></td>
            <td data-label={view === 'parcels' ? 'Weight' : 'Date'}>{view === 'parcels' ? `${order.weight.toFixed(2)} kg` : orderDate(order.date)}</td>
            <td><Link className="text-link" href={`/orders/${order.reference}${demo ? '?demo=1' : ''}`} aria-label={`Track ${order.reference}`}>Track <ArrowRight size={15} /></Link></td>
          </tr>;
        })}</tbody>
      </table>}
  </section>;
}

'use client';

import { useActionState } from 'react';
import { destinations } from '../../lib/shipping';
import { advanceParcel, checkInOrder, createParcel } from './fulfillment-actions';

export function CheckInForm({ reference }: { reference: string }) {
  const [error, action, pending] = useActionState(checkInOrder, '');
  return <form action={action} className="fulfillment-form">
    <input type="hidden" name="reference" value={reference} />
    <p>Simulate the seller purchase and warehouse arrival for this demo order.</p>
    {error && <p role="alert">{error}</p>}
    <button className="button primary" disabled={pending}>{pending ? 'Checking in…' : 'Simulate warehouse arrival'}</button>
  </form>;
}

export function ConsolidationForm({ orders }: {
  orders: { reference: string; warehouse: string; products: string }[];
}) {
  const [error, action, pending] = useActionState(createParcel, '');
  return <form action={action} className="content-card fulfillment-card fulfillment-form">
    <fieldset>
      <legend>Pack a demo parcel</legend>
      <p>Select ready orders from the same warehouse.</p>
      {orders.map((order) => <label key={order.reference} className="fulfillment-choice">
        <input type="checkbox" name="order" value={order.reference} disabled={pending} />
        <span><strong>{order.products}</strong><small>{order.reference} · {order.warehouse}</small></span>
      </label>)}
    </fieldset>
    <label htmlFor="parcel-destination">Ship to</label>
    <select id="parcel-destination" name="destination" required defaultValue="">
      <option value="" disabled>Select destination</option>
      {Object.keys(destinations).map((country) => <option key={country}>{country}</option>)}
    </select>
    {error && <p role="alert">{error}</p>}
    <button className="button primary" disabled={pending}>{pending ? 'Packing parcel…' : 'Create demo parcel'}</button>
  </form>;
}

export function ParcelProgressForm({ reference, status, label }: { reference: string; status: string; label: string }) {
  const [error, action, pending] = useActionState(advanceParcel, '');
  return <form action={action} className="fulfillment-form">
    <input type="hidden" name="reference" value={reference} />
    <input type="hidden" name="expected" value={status} />
    {error && <p role="alert">{error}</p>}
    <button className="button primary" disabled={pending}>{pending ? 'Updating tracking…' : label}</button>
  </form>;
}

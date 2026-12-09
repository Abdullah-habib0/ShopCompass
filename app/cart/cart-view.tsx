'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { money } from '../../lib/catalog';
import { placeCartOrder } from './actions';
import { useCart } from './cart-session';

export function CartView({ signedIn }: { signedIn: boolean }) {
  const cart = useCart();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');

  function submit() {
    startTransition(async () => {
      setError('');
      try {
        const items = cart.lines.map(({ id, quantity, price, option }) => ({ id, quantity, price, option }));
        const result = await placeCartOrder(cart.requestId, items);
        if ('error' in result) {
          setError(result.error);
          return;
        }
        await cart.clear();
        router.push(`/orders/${result.reference}`);
      } catch {
        setError('The order could not be confirmed. Try again.');
      }
    });
  }

  if (!cart.ready) return <p role="status">Loading your cart…</p>;
  if (!cart.lines.length) return <div className="empty-state"><h2>Your cart is empty</h2><Link className="button secondary" href="/search">Browse products</Link></div>;

  return <section className="content-card fulfillment-card">
    <ul className="fulfillment-list">{cart.lines.map((item) => <li key={item.id}>
      <div><Link href={`/products/${item.id}`}>{item.name}</Link><p>{item.option} · Quantity {item.quantity}</p></div>
      <strong>{money(item.price * item.quantity)}</strong>
      <button className="text-link" type="button" disabled={pending} onClick={() => cart.remove(item.id)} aria-label={`Remove ${item.name}`}>Remove</button>
    </li>)}</ul>
    <p><strong>Items subtotal {money(cart.lines.reduce((total, item) => total + item.price * item.quantity, 0))} USD</strong></p>
    {error && <p role="alert">{error}</p>}
    {signedIn ? <button className="button primary" type="button" disabled={pending} onClick={submit}>{pending ? 'Placing order…' : 'Place order'}</button>
      : <Link href="/sign-in?next=%2Fcart" className="button primary">Sign in to place order</Link>}
  </section>;
}

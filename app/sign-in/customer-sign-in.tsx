'use client';

import { useActionState } from 'react';
import { signInCustomer } from './actions';

export function CustomerSignIn({ destination, expired }: { destination: string; expired: boolean }) {
  const [error, action, pending] = useActionState(signInCustomer, '');
  return <section className="content-card sign-in-card">
    {expired && <p className="notice-banner" role="status">Your session expired. Sign in again to continue.</p>}
    <h1>Sign in</h1>
    <p>Sign in to view orders, warehouse items, and parcels in your account.</p>
    <form action={action} className="account-form">
      <input type="hidden" name="next" value={destination} />
      <label className="field">Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
      <label className="field">Password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button primary" type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Continue'}</button>
    </form>
  </section>;
}

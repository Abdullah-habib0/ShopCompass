'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { roles, useDemoSession, type DemoCustomer } from '../demo-session';

const demoUsers: Record<string, DemoCustomer> = {
  'customer-a@shopcompass.example': 'Test Customer A',
  'customer-b@shopcompass.example': 'Test Customer B',
};

export function SignInForm({ destination, forceExpired }: { destination: string; forceExpired: boolean }) {
  const router = useRouter();
  const { role, selectRole, expired } = useDemoSession();
  const [error, setError] = useState('');

  function activate(customer: DemoCustomer) {
    selectRole(customer);
    router.replace(destination);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const user = Object.hasOwn(demoUsers, email) ? demoUsers[email] : undefined;
    if (user && form.get('password') === 'shopcompass-demo') activate(user);
    else setError('Use the sample email and password below, or choose a test customer.');
  }

  return <section className="content-card sign-in-card">
    {(forceExpired || expired) && <p className="notice-banner" role="status">Your session expired. Sign in again to continue.</p>}
    <h1>Sign in</h1>
    <p>Use a demo account to explore the customer pages.</p>
    {role !== 'Guest' && <div className="signed-in-note"><span>Currently signed in as <strong>{role}</strong></span><button type="button" className="text-link" onClick={() => selectRole('Guest')}>Sign out</button></div>}
    <form onSubmit={submit} className="account-form">
      <label className="field">Email<input name="email" type="email" placeholder="customer-a@shopcompass.example" autoComplete="off" required /></label>
      <label className="field">Password<input name="password" type="password" autoComplete="off" required /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button primary" type="submit">Continue</button>
    </form>
    <p className="demo-credentials">Demo email <code>customer-a@shopcompass.example</code> or <code>customer-b@shopcompass.example</code>. Password <code>shopcompass-demo</code>.</p>
    <div className="quick-accounts"><strong>Quick sign-in · Demo only</strong><div>{roles.slice(1).map((name) => <button key={name} className="button secondary" type="button" onClick={() => activate(name as DemoCustomer)}>{name}</button>)}</div></div>
  </section>;
}

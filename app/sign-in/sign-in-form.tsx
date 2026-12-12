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
    const password = form.get('password');
    if (user && (password === 'test123' || password === 'shopcompass-demo')) activate(user);
    else setError('The email or password is incorrect.');
  }

  return <section className="content-card sign-in-card">
    {(forceExpired || expired) && <p className="notice-banner" role="status">Your session expired. Sign in again to continue.</p>}
    <h1>Sign in</h1>
    {role !== 'Guest' && <div className="signed-in-note"><span>Signed in</span><button type="button" className="text-link" onClick={() => selectRole('Guest')}>Sign out</button></div>}
    <form onSubmit={submit} className="account-form">
      <label className="field">Email<input name="email" type="email" placeholder="customer-a@shopcompass.example" autoComplete="off" required /></label>
      <label className="field">Password<input name="password" type="password" autoComplete="off" required /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button primary" type="submit">Continue</button>
    </form>
    <div className="quick-accounts"><strong>Choose an account</strong><div>{roles.slice(1).map((name, index) => <button key={name} className="button secondary" type="button" onClick={() => activate(name as DemoCustomer)}>Account {index === 0 ? 'A' : 'B'}</button>)}</div></div>
  </section>;
}

'use server';

import { redirect } from 'next/navigation';
import { safeCustomerDestination } from '../../backend/supabase/navigation';
import { createCustomerClient } from '../../backend/supabase/server';

export async function signInCustomer(_: string, form: FormData): Promise<string> {
  const email = form.get('email');
  const password = form.get('password');
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password || email.length > 254 || password.length > 1024) {
    return 'Enter your email and password.';
  }
  const client = await createCustomerClient();
  if (!client) return 'Account sign-in is unavailable.';
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (error.status === 429) return 'Too many attempts. Wait a moment and try again.';
    if (error.status && error.status >= 500) return 'Sign-in is unavailable right now. Try again in a moment.';
    return 'Sign-in failed. Check your email and password.';
  }
  redirect(safeCustomerDestination(form.get('next')));
}

export async function signOutCustomer() {
  const client = await createCustomerClient();
  await client?.auth.signOut({ scope: 'local' });
  redirect('/sign-in');
}

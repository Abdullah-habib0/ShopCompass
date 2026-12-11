'use server';

import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { assistantSessionCookie } from '../../lib/assistant-session';
import { safeCustomerDestination } from '../../backend/supabase/navigation';
import { createCustomerClient } from '../../backend/supabase/server';

// The marker records whether the account change was a sign-in or a sign-out (see lib/cart-owner.ts).
async function markAssistantSessionChange(change: 'in' | 'out') {
  (await cookies()).set(assistantSessionCookie, `${change}.${randomUUID()}`, {
    path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
  });
}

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
  await markAssistantSessionChange('in');
  redirect(safeCustomerDestination(form.get('next')));
}

export async function signOutCustomer() {
  const client = await createCustomerClient();
  await client?.auth.signOut({ scope: 'local' });
  await markAssistantSessionChange('out');
  redirect('/sign-in');
}

import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { supabaseConfig, supabaseSessionCookieOptions } from './config';

export async function createCustomerClient() {
  const config = supabaseConfig();
  if (!config) return null;
  const store = await cookies();

  return createServerClient(config.url, config.key, {
    cookieOptions: supabaseSessionCookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll(changes) {
        try {
          for (const { name, value, options } of changes) store.set(name, value, options);
        } catch {
          // The proxy writes refreshed cookies for read-only Server Components.
        }
      },
    },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}

export async function getOrderSession() {
  const supabase = await createCustomerClient();
  if (!supabase) return { mode: 'demo' } as const;
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims.sub) return { mode: 'guest' } as const;
  return { mode: 'signed-in', supabase } as const;
}

import type { NextRequest } from 'next/server';
import { refreshSession } from './backend/supabase/refresh-session';

export function proxy(request: NextRequest) {
  return refreshSession(request);
}

export const config = { matcher: ['/sign-in', '/cart', '/orders/:path*', '/favorites', '/products/:path*', '/shipping-estimator'] };

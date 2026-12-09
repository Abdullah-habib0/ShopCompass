import 'server-only';

import { createHmac, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { createCustomerClient } from './supabase/server';
import { isCartSnapshot } from '../lib/assistant-cart';

const guestCookie = 'sc-assistant-guest';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const maxBodyBytes = 12_000;
type Operation = 'chat' | 'history' | 'delete' | 'cart-ack' | 'confirm';

function error(status: number, detail: string) {
  return Response.json({ detail }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function requestBody(request: Request): Promise<string> {
  if (!request.headers.get('content-type')?.startsWith('application/json') || !request.body) {
    throw new Error('A JSON body is required.');
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > maxBodyBytes) {
      await reader.cancel();
      throw new Error('The message is too long.');
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function assistantConfigured() {
  return Boolean(process.env.SHOPCOMPASS_ASSISTANT_URL && process.env.SHOPCOMPASS_ASSISTANT_BRIDGE_KEY);
}

async function identityHeaders(request: Request, bridgeKey: string): Promise<Record<string, string> | null> {
  const store = await cookies();
  const supabase = await createCustomerClient();
  const { data: claims } = supabase ? await supabase.auth.getClaims() : { data: null };
  if (supabase && claims?.claims.sub) {
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !data.session?.access_token) return null;
    store.delete(guestCookie);
    return { Authorization: `Bearer ${data.session.access_token}` };
  }

  const existing = store.get(guestCookie)?.value;
  const guest = existing && uuid.test(existing) ? existing : randomUUID();
  if (guest !== existing) {
    store.set(guestCookie, guest, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
  }
  const ip = process.env.VERCEL === '1'
    ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() : undefined;
  const network = createHmac('sha256', bridgeKey).update(ip || 'unknown-network').digest('hex');
  return { 'X-ShopCompass-Guest': guest, 'X-ShopCompass-Network': network };
}

export async function forwardAssistant(request: Request, operation: Operation) {
  const url = process.env.SHOPCOMPASS_ASSISTANT_URL;
  const bridgeKey = process.env.SHOPCOMPASS_ASSISTANT_BRIDGE_KEY;
  if (!url || !bridgeKey || bridgeKey.length < 32) return error(503, 'The assistant is temporarily unavailable.');
  if (request.headers.get('origin') !== (process.env.SHOPCOMPASS_STOREFRONT_ORIGIN || new URL(request.url).origin)) {
    return error(403, 'Open the ShopCompass storefront to continue.');
  }
  let body: string;
  try {
    body = await requestBody(request);
    const payload = JSON.parse(body) as Record<string, unknown> | null;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid request.');
    if ((operation === 'cart-ack' || 'cart' in payload) && !isCartSnapshot(payload.cart)) throw new Error('Invalid cart.');
  } catch {
    return error(400, 'Check your message and try again.');
  }

  try {
    const identity = await identityHeaders(request, bridgeKey);
    if (!identity) return error(401, 'Sign in again to continue.');
    const suffix = operation === 'history' || operation === 'cart-ack' || operation === 'confirm' ? '/' + operation : '';
    const path = '/api/v1/chat' + suffix;
    const target = new URL(path, url);
    if (target.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
      return error(503, 'The assistant is temporarily unavailable.');
    }
    const result = await fetch(target, {
      method: operation === 'delete' ? 'DELETE' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-ShopCompass-Bridge': bridgeKey, ...identity },
      body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(34_000),
    });
    if (result.status === 204) return new Response(null, { status: 204 });
    if (result.status >= 500) return error(503, 'The assistant is temporarily unavailable. Please try again.');
    return Response.json(await result.json(), { status: result.status, headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return error(503, 'The assistant is temporarily unavailable. Please try again.');
  }
}

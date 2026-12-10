import 'server-only';

import { createHmac, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { createCustomerClient } from './supabase/server';
import { isCartSnapshot } from '../lib/assistant-cart';
import { assistantStreamType } from '../lib/assistant-stream';

const guestCookie = 'sc-assistant-guest';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const maxBodyBytes = 12_000;
type Operation = 'chat' | 'history' | 'delete' | 'cart-ack' | 'confirm';

function error(status: number, detail: string) {
  return Response.json({ detail }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

// Server-side diagnostics only: never log request bodies, tokens, cookies or the bridge key.
function log(level: 'warn' | 'error', operation: Operation, message: string, details: Record<string, unknown> = {}) {
  console[level](`[assistant-bridge] ${operation}: ${message}`, details);
}

function failure(cause: unknown): Record<string, unknown> {
  if (!(cause instanceof Error)) return { error: typeof cause };
  const inner = cause.cause instanceof Error ? cause.cause as Error & { code?: string } : undefined;
  return {
    error: cause.name,
    // fetch() failures carry safe messages ("fetch failed"); a SyntaxError can quote response text.
    ...(cause.name === 'TypeError' ? { message: cause.message } : {}),
    ...(inner ? { cause: inner.code ?? inner.name } : {}),
  };
}

async function upstreamDetail(result: Response): Promise<unknown> {
  try {
    const body = await result.clone().json() as { detail?: unknown } | null;
    return typeof body?.detail === 'string' ? body.detail : undefined;
  } catch {
    return undefined;
  }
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
  // The URL binding is only available in functions, while the layout can be built statically.
  return (process.env.SHOPCOMPASS_ASSISTANT_BRIDGE_KEY?.length ?? 0) >= 32;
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
  const internalUrl = process.env.SHOPCOMPASS_INTERNAL_ASSISTANT_URL;
  const url = internalUrl || process.env.SHOPCOMPASS_ASSISTANT_URL;
  const bridgeKey = process.env.SHOPCOMPASS_ASSISTANT_BRIDGE_KEY;
  if (!url || !bridgeKey || bridgeKey.length < 32) {
    log('error', operation, 'assistant bridge is not configured', {
      url: internalUrl ? 'service binding' : url ? 'standalone URL' : 'missing',
      SHOPCOMPASS_ASSISTANT_BRIDGE_KEY: !bridgeKey ? 'missing' : bridgeKey.length < 32 ? 'shorter than 32 characters' : 'set',
    });
    return error(503, 'The assistant is temporarily unavailable.');
  }
  const expectedOrigin = process.env.SHOPCOMPASS_STOREFRONT_ORIGIN || new URL(request.url).origin;
  if (request.headers.get('origin') !== expectedOrigin) {
    log('warn', operation, 'rejected cross-origin request', { origin: request.headers.get('origin'), expectedOrigin });
    return error(403, 'Open the ShopCompass storefront to continue.');
  }
  let body: string;
  try {
    body = await requestBody(request);
    const payload = JSON.parse(body) as Record<string, unknown> | null;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid request.');
    if ((operation === 'cart-ack' || 'cart' in payload) && !isCartSnapshot(payload.cart)) throw new Error('Invalid cart.');
  } catch (cause) {
    // JSON.parse messages quote the body, so log only reasons this function wrote itself.
    const reason = cause instanceof SyntaxError ? 'Body is not valid JSON.' : cause instanceof Error ? cause.message : 'Unknown';
    log('warn', operation, 'rejected request body', { reason });
    return error(400, 'Check your message and try again.');
  }

  try {
    const identity = await identityHeaders(request, bridgeKey);
    if (!identity) {
      log('warn', operation, 'signed-in customer has no usable Supabase session');
      return error(401, 'Sign in again to continue.');
    }
    const suffix = operation === 'history' || operation === 'cart-ack' || operation === 'confirm' ? '/' + operation : '';
    const path = 'api/v1/chat' + suffix;
    const target = internalUrl ? new URL(path, url.endsWith('/') ? url : url + '/') : new URL('/' + path, url);
    const allowsHttp = internalUrl || ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
    if (target.protocol !== 'https:' && !(target.protocol === 'http:' && allowsHttp)) {
      log('error', operation, 'assistant URL has an unsupported protocol', {
        protocol: target.protocol, hostname: target.hostname,
      });
      return error(503, 'The assistant is temporarily unavailable.');
    }
    const streaming = operation === 'chat' && request.headers.get('accept') === assistantStreamType;
    const result = await fetch(target, {
      method: operation === 'delete' ? 'DELETE' : 'POST',
      headers: {
        'Content-Type': 'application/json', Accept: streaming ? assistantStreamType : 'application/json',
        'X-ShopCompass-Bridge': bridgeKey, ...identity,
      },
      body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(34_000)]),
    });
    if (result.status === 204) return new Response(null, { status: 204 });
    if (result.status >= 400) {
      // The assistant service only returns fixed, customer-safe detail strings.
      log(result.status >= 500 ? 'error' : 'warn', operation, 'assistant service returned an error', {
        status: result.status, detail: await upstreamDetail(result),
      });
    }
    if (result.status >= 500) return error(503, 'The assistant is temporarily unavailable. Please try again.');
    if (streaming && result.headers.get('content-type')?.startsWith(assistantStreamType)) {
      return new Response(result.body, {
        status: result.status,
        headers: { 'Content-Type': assistantStreamType, 'Cache-Control': 'private, no-store, no-transform' },
      });
    }
    return Response.json(await result.json(), { status: result.status, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (cause) {
    if (request.signal.aborted) {
      log('warn', operation, 'browser closed the request before the assistant answered');
    } else {
      const timedOut = cause instanceof Error && cause.name === 'TimeoutError';
      log('error', operation, timedOut ? 'assistant service timed out after 34s' : 'assistant service request failed', failure(cause));
    }
    return error(503, 'The assistant is temporarily unavailable. Please try again.');
  }
}

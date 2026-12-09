import 'server-only';
import { getCatalogProducts } from '../catalog/service';
import { getOrderSession } from '../supabase/server';
import { readFavorite, readFavoriteIds, writeFavorite } from './repository';

/** Keeps existing demo favorites available until the hosted migration is applied. */
export function usesDatabaseFavorites() {
  return process.env.SHOPCOMPASS_FAVORITES_SOURCE === 'supabase';
}

export async function getCustomerFavorites() {
  if (!usesDatabaseFavorites()) return { mode: 'demo' } as const;
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return { mode: 'guest' } as const;
  const ids = await readFavoriteIds(session.supabase);
  const products = ids && await getCatalogProducts(ids);
  return products ? { mode: 'signed-in', products } as const : { mode: 'unavailable' } as const;
}

export async function getProductFavorite(productId: string) {
  if (!usesDatabaseFavorites()) return { mode: 'demo' } as const;
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return { mode: 'guest' } as const;
  const saved = await readFavorite(session.supabase, productId);
  return saved === null ? { mode: 'unavailable' } as const : { mode: 'signed-in', saved } as const;
}

export async function saveCustomerFavorite(productId: string, saved: boolean) {
  if (!usesDatabaseFavorites()) return 'Favorites are unavailable.';
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return 'Sign in to update your favorites.';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(productId) || productId.length > 150) return 'That product is unavailable.';
  return await writeFavorite(session.supabase, productId, saved) ? '' : 'We couldn’t update your favorites. Try again.';
}

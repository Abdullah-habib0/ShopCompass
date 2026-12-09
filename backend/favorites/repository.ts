import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export async function readFavoriteIds(client: SupabaseClient) {
  const { data, error } = await client.from('customer_favorites').select('product_id')
    .order('created_at', { ascending: false }).order('product_id');
  if (error || !data || !data.every((row) => typeof row.product_id === 'string')) return null;
  return data.map((row): string => row.product_id);
}

export async function readFavorite(client: SupabaseClient, productId: string) {
  const { data, error } = await client.from('customer_favorites').select('product_id').eq('product_id', productId).maybeSingle();
  return error ? null : Boolean(data);
}

export async function writeFavorite(client: SupabaseClient, productId: string, saved: boolean) {
  const rows = client.from('customer_favorites');
  const { error } = saved
    ? await rows.upsert({ product_id: productId }, { onConflict: 'customer_id,product_id', ignoreDuplicates: true })
    : await rows.delete().eq('product_id', productId);
  return !error;
}

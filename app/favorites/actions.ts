'use server';

import { revalidatePath } from 'next/cache';
import { saveCustomerFavorite } from '../../backend/favorites/service';

export async function setFavorite(previous: { saved: boolean; error: string }, form: FormData) {
  const productId = form.get('product');
  const change = form.get('change');
  if (typeof productId !== 'string' || (change !== 'save' && change !== 'remove')) {
    return { saved: previous.saved, error: 'That product is unavailable.' };
  }
  const saved = change === 'save';
  const error = await saveCustomerFavorite(productId, saved);
  if (error) return { saved: previous.saved, error };
  revalidatePath('/favorites');
  revalidatePath(`/products/${productId}`);
  return { saved, error: '' };
}

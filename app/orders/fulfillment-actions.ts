'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { consolidateOrders, progressParcel, receiveOrder } from '../../backend/fulfillment/service';
import { getOrderSession } from '../../backend/supabase/server';

export async function checkInOrder(_: string, form: FormData) {
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return 'Sign in to check in a demo order.';
  const result = await receiveOrder(session.supabase, form.get('reference'));
  if ('error' in result) return result.error;
  revalidatePath('/orders');
  redirect('/orders?view=warehouse');
}

export async function createParcel(_: string, form: FormData) {
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return 'Sign in to create a demo parcel.';
  const result = await consolidateOrders(session.supabase, form.getAll('order'), form.get('destination'));
  if ('error' in result) return result.error;
  revalidatePath('/orders');
  redirect(`/orders/${result.reference}`);
}

export async function advanceParcel(_: string, form: FormData) {
  const session = await getOrderSession();
  if (session.mode !== 'signed-in') return 'Sign in to update your demo parcel.';
  const result = await progressParcel(session.supabase, form.get('reference'), form.get('expected'));
  if ('error' in result) return result.error;
  revalidatePath('/orders');
  revalidatePath(`/orders/${result.reference}`);
  return '';
}

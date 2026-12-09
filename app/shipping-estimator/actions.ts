'use server';

import { getShippingEstimate } from '../../backend/shipping/service';

export async function estimateCustomerShipping(form: FormData) {
  return getShippingEstimate(form.getAll('order'), form.get('destination'));
}

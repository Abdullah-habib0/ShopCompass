/**
 * Decide whether a cart saved in this browser still belongs to the current visitor.
 *
 * The storefront writes an account-change marker cookie on every sign-in ("in.<id>") and
 * sign-out ("out.<id>"); it is empty before either. A cart remembers the marker it was saved
 * under, so a cart never outlives the account that built it on a shared browser.
 */
export type CartOwnership = 'keep' | 'adopt' | 'clear';

export function cartOwnership(cartMarker: string | undefined, currentMarker: string): CartOwnership {
  const saved = cartMarker ?? '';
  if (saved === currentMarker) return 'keep';
  // A guest's cart carries into the account they sign in to, so they can check it out.
  if (currentMarker.startsWith('in.') && !saved.startsWith('in.')) return 'adopt';
  // After a sign-out, or under a different sign-in, the cart may belong to someone else.
  return 'clear';
}

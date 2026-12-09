'use client';

import { useActionState } from 'react';
import { Heart } from 'lucide-react';
import { setFavorite } from './actions';

export function FavoriteToggle({ id, name, saved, compact = false }: { id: string; name: string; saved: boolean; compact?: boolean }) {
  const [status, action, pending] = useActionState(setFavorite, { saved, error: '' });
  const label = status.saved ? 'Remove from favorites' : 'Save to favorites';
  return <form action={action}>
    <input type="hidden" name="product" value={id} />
    <input type="hidden" name="change" value={status.saved ? 'remove' : 'save'} />
    <button type="submit" className={compact ? 'favorite-button saved-heart' : 'button secondary'}
      aria-label={`${status.saved ? 'Remove' : 'Save'} ${name} ${status.saved ? 'from' : 'to'} favorites`} disabled={pending}>
      <Heart size={17} fill={status.saved ? 'currentColor' : 'none'} />
      {!compact && (pending ? 'Saving…' : label)}
    </button>
    {status.error && <p className={compact ? 'favorite-feedback field-error' : 'field-error'} role="alert">{status.error}</p>}
  </form>;
}

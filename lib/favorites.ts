import type { DemoCustomer } from '../app/demo-session';
import { trending } from './catalog';

const savedProducts: Record<DemoCustomer, { index: number; priceChange?: number }[]> = {
  'Test Customer A': [{ index: 0, priceChange: -4 }, { index: 1, priceChange: -8 }, { index: 2 }, { index: 3 }, { index: 6, priceChange: -3 }, { index: 8, priceChange: 2 }],
  'Test Customer B': [{ index: 4, priceChange: -2 }, { index: 5 }, { index: 7 }, { index: 9, priceChange: -5 }],
};

function key(customer: DemoCustomer) { return `shopcompass-removed-favorites-${customer}`; }

export function readRemovedFavorites(customer: DemoCustomer): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key(customer)) || '[]');
    return Array.isArray(data) ? data.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function writeRemovedFavorites(customer: DemoCustomer, removed: string[]) {
  try { localStorage.setItem(key(customer), JSON.stringify(removed)); } catch { /* The visible demo still updates. */ }
}

export function getFavorites(customer: DemoCustomer, removed: string[] = []) {
  return savedProducts[customer].map(({ index, priceChange }) => ({ item: trending[index], priceChange })).filter(({ item }) => !removed.includes(item.id));
}

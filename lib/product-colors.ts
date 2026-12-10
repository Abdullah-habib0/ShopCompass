import type { Product } from './catalog';

const colorsByCategory: Record<Product['category'], string[]> = {
  Fashion: ['Sand', 'Olive', 'Charcoal'],
  Sneakers: ['Ivory', 'Sand', 'Charcoal'],
  Electronics: ['Original', 'Graphite', 'Blush'],
  Home: ['Oat', 'Sage', 'Charcoal'],
  Beauty: ['Amber'],
  Collectibles: ['Cream', 'Sand'],
};
const sizeWords = new Set(['small', 'medium', 'large']);
const swatches: Record<string, string> = {
  Original: '#899572', Sand: '#c2ad8f', Olive: '#697357', Charcoal: '#3d403d', Ivory: '#eee7d7', Graphite: '#505254',
  Blush: '#dca8ac', Oat: '#ddd1bc', Sage: '#93a08b', Amber: '#a36228', Cream: '#e5d9c1', Black: '#252525',
  White: '#f6f5f1', Navy: '#26324d', Burgundy: '#6d2335', Orange: '#c0582b', Cobalt: '#2f4fa2', Brown: '#4a3428',
  Ecru: '#e8dfcc', Pink: '#efc9cf', Silver: '#c4c7ca', Forest: '#2f4a35', Cinnamon: '#9c5a33', Gray: '#8b8f91',
  Moss: '#6b7445', Natural: '#e4d8bf', Blue: '#5b6f8f', Taupe: '#8f7f72', Onyx: '#2b2b2d', Putty: '#c8bba5',
  Chalk: '#ecebe4', Chrome: '#b9bec3', Fern: '#4f7a4a', Gold: '#c9a646', Mint: '#bfe3d0', Red: '#b8342f',
  Rust: '#a4502b', Yellow: '#e9c84b',
};

/**
 * The colour a product name states after " · " ("Navy and Cream"), or undefined for sizes and counts
 * ("120 ml", "Set of 2"). Must match name_color in backend/assistant/app/services/cart.py.
 */
export function nameColor(name: string): string | undefined {
  const color = name.split(' · ')[1]?.split(',')[0].trim();
  if (!color || /\d/.test(color) || sizeWords.has(color.toLowerCase())) return undefined;
  return color;
}

/** Colours to offer: the one the name states, otherwise the category's choices. */
export function productColors(item: Pick<Product, 'name' | 'category'>): string[] {
  const color = nameColor(item.name);
  return color ? [color] : colorsByCategory[item.category];
}

function shade(color: string) {
  return swatches[color] ?? color.split(' ').reverse().map((word) => swatches[word]).find(Boolean) ?? '#cfc8bb';
}

/** CSS background for a colour swatch; two-tone names ("Navy and Cream") are split diagonally. */
export function swatch(color: string) {
  const [first, second] = color.split(' and ');
  return second ? `linear-gradient(135deg, ${shade(first)} 50%, ${shade(second)} 50%)` : shade(color);
}

import { assortment } from './catalog-assortment';
import { buildCatalogOptions } from './catalog-options';

export const sources = ['Lotus Market', 'Kite Direct', 'Harbor Bazaar'] as const;
export const departments = ['Fashion', 'Sneakers', 'Electronics', 'Home', 'Beauty', 'Collectibles'] as const;
export const categories = [...departments, 'Services', 'Shipping'];
export type Stock = 'In stock' | 'Low stock' | 'Out of stock';
export type Product = {
  id: string;
  name: string;
  category: typeof departments[number];
  source: typeof sources[number];
  price: number;
  original?: number;
  rating: number;
  sold: number;
  stock: Stock;
  image: number;
  option?: { label: string; baseId: string };
  marketplace?: boolean;
};

export const trending: Product[] = [
  { id: 'field-canvas', name: 'Field Canvas Crossbody Bag', category: 'Fashion', source: 'Harbor Bazaar', price: 24, original: 32, rating: 4.8, sold: 2300, stock: 'In stock', image: 0 },
  { id: 'court-82', name: 'Court 82 Suede Sneakers · Ivory', category: 'Sneakers', source: 'Lotus Market', price: 58, original: 72, rating: 4.7, sold: 1900, stock: 'Low stock', image: 1 },
  { id: 'moss-68', name: 'Moss 68 Wireless Mechanical Keyboard', category: 'Electronics', source: 'Kite Direct', price: 64, original: 79, rating: 4.9, sold: 3200, stock: 'In stock', image: 2 },
  { id: 'stoneware-ribbed', name: 'Ribbed Stoneware Mug · Oat', category: 'Home', source: 'Harbor Bazaar', price: 14, rating: 4.8, sold: 870, stock: 'In stock', image: 3 },
  { id: 'rice-barrier', name: 'Rice Barrier Face Oil · 30 ml', category: 'Beauty', source: 'Lotus Market', price: 18, original: 23, rating: 4.6, sold: 1200, stock: 'In stock', image: 4 },
  { id: 'porch-cat', name: 'Porch Cat Vinyl Figure · Cream', category: 'Collectibles', source: 'Harbor Bazaar', price: 22, rating: 4.9, sold: 648, stock: 'Low stock', image: 5 },
  { id: 'studio-wireless', name: 'Studio Wireless Headphones · Charcoal', category: 'Electronics', source: 'Kite Direct', price: 48, original: 59, rating: 4.7, sold: 1400, stock: 'In stock', image: 8 },
  { id: 'ridge-jacket', name: 'Ridge Lightweight Zip Jacket · Moss', category: 'Fashion', source: 'Lotus Market', price: 42, rating: 4.6, sold: 940, stock: 'In stock', image: 9 },
  { id: 'studio-sleeve', name: 'Studio Canvas Laptop Sleeve · Sand', category: 'Electronics', source: 'Harbor Bazaar', price: 21, rating: 4.8, sold: 760, stock: 'Out of stock', image: 10 },
  { id: 'arc-lamp', name: 'Arc Dimmable Desk Lamp · Chalk', category: 'Home', source: 'Kite Direct', price: 36, original: 45, rating: 4.7, sold: 1100, stock: 'In stock', image: 11 },
];

const keyboardLines = [
  ['Cinder', 'Onyx', 12], ['Petal', 'Blush', 13], ['Relay', 'Putty', 14], ['Harbor', 'Navy', 15], ['Canopy', 'Sage', 2],
] as const;
const keyboardModels = ['60 Lite', '65 Studio', '68 Wireless', '75 Tactile', '84 Classic', '87 Air', '96 Pro', '98 Silent', '104 Plus', 'TKL Cable'];
const keyboards: Product[] = keyboardModels.flatMap((model, modelIndex) => keyboardLines.map(([line, tone, image], index): Product => ({
  id: `${line.toLowerCase()}-${model.toLowerCase().replace(' ', '-')}`,
  name: `${line} ${model} Mechanical Keyboard · ${tone}`,
  category: 'Electronics',
  source: sources[(index + modelIndex) % sources.length],
  price: 39 + modelIndex * 5 + index * 3,
  original: index % 2 === 0 ? 49 + modelIndex * 5 + index * 3 : undefined,
  rating: 4.5 + (index % 5) / 10,
  sold: 245 + 62 * modelIndex + index * 193,
  stock: index === 2 ? 'Low stock' : index === 4 && modelIndex % 2 === 0 ? 'Out of stock' : 'In stock',
  image,
}))).slice(0, 47);

const assortmentRows = Math.max(...assortment.map((group) => group.listings.length));
const categoryAdditions = Array.from({ length: assortmentRows }, (_, row) => row).flatMap((row) =>
  assortment.flatMap(({ category, firstImage, listings }, groupIndex): Product[] => {
    const listing = listings[row];
    if (!listing) return [];
    const [id, name, price, rating, sold, stock = 'In stock', original] = listing;
    return [{
      id, name, category, price, rating, sold, stock, original, image: firstImage + row,
      source: sources[(row + groupIndex) % sources.length],
    }];
  }),
);

const coreCatalog = [...trending, ...categoryAdditions, ...keyboards];
export const catalog: Product[] = [...coreCatalog, ...buildCatalogOptions(coreCatalog, categoryAdditions), {
  id: 'willow-numpad', name: 'Willow Wireless Mechanical Numpad', category: 'Electronics', source: 'Lotus Market',
  price: 29, rating: 4.7, sold: 342, stock: 'Low stock', image: 2, marketplace: true,
}];
export const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
export const soldCount = (value: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value).toLowerCase();
export const photo = (image: number) => `/media/catalog-${image}.webp`;

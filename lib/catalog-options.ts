import type { Product } from './catalog';

type Option = readonly [label: string, priceMultiplier: number];

const categoryTotals: Record<Product['category'], number> = {
  Fashion: 85,
  Sneakers: 85,
  Electronics: 89,
  Home: 80,
  Beauty: 80,
  Collectibles: 80,
};

const packOptions: Option[] = [
  ['2-pack', 1.85], ['3-pack', 2.65], ['4-pack', 3.4], ['5-pack', 4.1], ['6-pack', 4.75], ['8-pack', 6.1],
];
const apparelOptions: Option[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL'].map((size) => [`Size ${size}`, 1]);
const shoeOptions: Option[] = [38, 39, 40, 41, 42].map((size) => [`EU ${size}`, 1]);
const accessoryOptions: Option[] = [
  ['Mini', 0.8], ['Compact', 0.9], ['Medium', 1], ['Large', 1.15], ['Extra large', 1.25], ['Gift boxed', 1.1],
];
const capOptions: Option[] = [54, 56, 58, 60, 62].map((size) => [`${size} cm fit`, 1]);
const scarfOptions: Option[] = [120, 140, 160, 180, 200].map((length, index) => [`${length} cm length`, 0.8 + index * 0.1]);
const giftOptions: Option[] = [
  ['Gift box', 1.12], ['With gift sleeve', 1.08], ['Pair set', 1.8], ['Gift-boxed pair', 1.95],
  ['3-piece set', 2.55], ['4-piece set', 3.2],
];
const displayOptions: Option[] = [
  ['With display sleeve', 1.12], ['With display stand', 1.2], ['With protective case', 1.35],
  ['Gift boxed', 1.15], ['Collector pair', 1.8], ['Gift-boxed pair', 1.95],
];

const productOptions: Record<string, Option[]> = {
  'sienna-shoulder-bag': accessoryOptions,
  'market-canvas-tote': accessoryOptions,
  'trail-cotton-cap': capOptions,
  'hearth-knit-scarf': scarfOptions,
  'grove-pleated-lamp': giftOptions,
  'still-gooseneck-kettle': giftOptions,
  'dial-matte-wall-clock': giftOptions,
  'chalk-stoneware-plates': giftOptions,
  'cedar-amber-candle': giftOptions,
  'amber-glow-serum': giftOptions,
};

function optionsFor(product: Product) {
  if (productOptions[product.id]) return productOptions[product.id];
  if (product.category === 'Fashion') return apparelOptions;
  if (product.category === 'Sneakers') return shoeOptions;
  if (product.category === 'Collectibles') return displayOptions;
  return packOptions;
}

function makeOptionListing(product: Product, [label, multiplier]: Option, position: number): Product {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    ...product,
    id: `${product.id}-${slug}`,
    name: `${product.name} · ${label}`,
    option: { label, baseId: product.id },
    price: Math.round(product.price * multiplier * 100) / 100,
    original: undefined,
    sold: Math.floor(product.sold / (position + 2)),
  };
}

export function buildCatalogOptions(core: readonly Product[], assortment: readonly Product[]) {
  return Object.entries(categoryTotals).flatMap(([category, total]) => {
    const products = assortment.filter((product) => product.category === category);
    const toAdd = total - core.filter((product) => product.category === category).length;
    const optionsByProduct = products.map(optionsFor);
    const rounds = Math.max(0, ...optionsByProduct.map((options) => options.length));
    const listings: Product[] = [];

    // Each round adds at most one option per base product so nearby results stay varied.
    for (let position = 0; position < rounds && listings.length < toAdd; position++) {
      for (let index = 0; index < products.length && listings.length < toAdd; index++) {
        const option = optionsByProduct[index][position];
        if (!option) continue;
        const listing = makeOptionListing(products[index], option, position);
        if (listing.price <= 150) listings.push(listing);
      }
    }
    return listings;
  });
}

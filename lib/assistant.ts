import type { DemoRole } from '../app/demo-session';
import { catalog, type Product } from './catalog';
import { getFavorites, readRemovedFavorites } from './favorites';
import { getOrder, getOrders, type DemoOrder } from './orders';
import { policies } from './policies';
import { services } from './services';
import { destinations, estimateShipping, isEligible } from './shipping';

type Followup = 'order' | 'destination';
export type AssistantAnswer = {
  text: string;
  products?: Product[];
  service?: typeof services[number];
  policy?: typeof policies[number];
  order?: DemoOrder;
  quote?: ReturnType<typeof estimateShipping>;
  link?: { href: string; label: string };
  followup?: Followup;
  retry?: boolean;
};

export const guestSuggestions = ['Find a keyboard under $70', 'What does quality inspection cost?', 'How do customs work?'];
export const customerSuggestions = ['Where is order SC-261128-0042?', 'Show my favorites', 'Estimate shipping to Dubai'];

const servicePhrases = [
  /quality inspection|inspection (?:cost|price|photos)/,
  /extra photos|additional photos/,
  /extra packaging|reinforced packaging/,
  /consolidation (?:cost|price)|parcel consolidation/,
  /reshoot|replacement photo/,
];
const filler = /\b(find|show|look|for|me|some|a|an|any|the|products?|please|search|with|what|do|you|have|can|i)\b/g;

export function assistantAnswer(prompt: string, role: DemoRole, expired: boolean, pending?: Followup, retried = false): AssistantAnswer {
  const text = prompt.toLowerCase().trim();
  const reference = /\bSCP?-\d{6}-\d{4}\b/i.exec(prompt)?.[0];
  const asksOrder = pending === 'order' || Boolean(reference) || /track|\border\b|where is .*parcel/.test(text);
  const asksFavorites = /favo[u]?rites|saved products/.test(text);
  const asksEstimate = pending === 'destination' || /estimat(?:e|ion).*shipp|shipping (?:rate|estimate|cost)|ship(?:ping)? to /.test(text);

  if (/^(?:(?:please|can you|could you)\s+)*(?:buy|place (?:an |the |my )?order|pay|cancel|refund|checkout|change|update|edit|delete|remove|save|add to cart)\b/.test(text)) {
    return { text: 'I can’t place orders, make payments, cancel orders, or change your account. Here’s how shopping works.', link: { href: '/#how-it-works', label: 'See how it works' } };
  }
  if (/^https?:\/\//.test(text)) {
    try {
      const url = new URL(prompt.trim());
      const validHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === 'shopcompass.demo';
      const match = /^\/products\/([a-z\d-]+)\/?$/i.exec(url.pathname);
      const product = validHost && match && catalog.find((item) => item.id === match[1]);
      if (product) return { text: 'Here’s the product from that link.', products: [product] };
    } catch { /* The link error below also covers malformed URLs. */ }
    return { text: 'That product link isn’t supported. Try a ShopCompass demo product link or search by product name.', link: { href: '/search', label: 'Search products' } };
  }
  if (asksOrder || asksFavorites || asksEstimate) {
    if (expired) return { text: 'Your session expired.', link: { href: '/sign-in?demo=1&expired=1', label: 'Sign in again' } };
    if (role === 'Guest') {
      const destination = asksFavorites ? '/favorites?demo=1' : asksEstimate ? '/shipping-estimator' : '/orders?demo=1';
      return { text: `Sign in to see your ${asksFavorites ? 'favorites' : asksEstimate ? 'shipping estimates' : 'orders'}.`, link: { href: `/sign-in?demo=1&next=${encodeURIComponent(destination)}`, label: 'Sign in' } };
    }
    if (asksFavorites) {
      const products = getFavorites(role, readRemovedFavorites(role)).slice(0, 3).map(({ item }) => item);
      return { text: products.length ? 'Here are some of your saved products.' : 'Your demo favorites list is empty.', products, link: { href: '/favorites?demo=1', label: 'View all favorites' } };
    }
    if (asksEstimate) {
      const destination = (Object.keys(destinations) as (keyof typeof destinations)[]).find((name) => text.includes(name.toLowerCase()))
        ?? (/dubai|\buae\b/.test(text) ? 'Dubai, United Arab Emirates' : /\busa\b|\bus\b/.test(text) ? 'United States' : /\buk\b/.test(text) ? 'United Kingdom' : undefined);
      if (!destination) return { text: 'Where are you shipping to? Choose one of the demo destinations.', followup: 'destination' };
      const order = reference ? getOrder(role, reference) : getOrders(role).find(isEligible);
      if (!order || !isEligible(order)) return { text: 'I couldn’t find an eligible warehouse order for that estimate.', link: { href: '/shipping-estimator', label: 'Open shipping estimator' } };
      return { text: `Here’s a demo estimate for ${order.reference} to ${destination}.`, quote: estimateShipping([order], destination), link: { href: `/shipping-estimator?order=${order.reference}`, label: 'Compare shipping options' } };
    }
    if (!retried && /tracking failure/.test(text)) return { text: 'I couldn’t reach tracking right now.', retry: true };
    if (!reference) return { text: 'Which order number should I look up?', followup: 'order' };
    const order = getOrder(role, reference);
    if (!order) return { text: 'I couldn’t find that order in your demo account.', link: { href: '/orders?demo=1', label: 'View my orders' } };
    return { text: 'Here’s the latest information for your order.', order };
  }

  const serviceIndex = servicePhrases.findIndex((phrase) => phrase.test(text));
  if (serviceIndex >= 0 && !text.includes('policy')) return { text: 'Here’s what the warehouse service includes.', service: services[serviceIndex] };
  const policy = policies.find(({ topic }) => text.includes(topic.toLowerCase()));
  if (policy) return { text: policy.body, policy };

  const budget = /(?:under|below|up to|less than)\s*(?:usd\s*|\$)?\s*(\d+(?:\.\d{1,2})?)/i.exec(prompt);
  const terms = text.replace(budget?.[0].toLowerCase() || /$^/, '').replace(filler, ' ').match(/[a-z\d-]+/g) || [];
  const products = terms.length ? catalog.filter((item) => {
    const description = `${item.name} ${item.category} ${item.source} sc-p-${item.id}`.toLowerCase();
    return !item.marketplace && terms.every((term) => description.includes(term)) && (!budget || item.price <= Number(budget[1]));
  }).slice(0, 3) : [];

  if (products.length) return { text: 'Here are a few matches from the demo catalog.', products };
  return { text: 'I couldn’t find a match in the demo catalog. Try a product name or a category.', link: { href: '/search', label: 'Browse products' } };
}

export function assistantActivity(prompt: string, pending?: Followup) {
  if (pending === 'order' || /\border\b|track/i.test(prompt)) return 'Checking your orders…';
  if (pending === 'destination' || /shipping|estimate/i.test(prompt)) return 'Checking demo shipping rates…';
  if (/favorites/i.test(prompt)) return 'Looking up your favorites…';
  if (/customs|inspection|policy|storage/i.test(prompt)) return 'Checking ShopCompass help…';
  return 'Searching demo products…';
}

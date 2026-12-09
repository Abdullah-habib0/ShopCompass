import type { DemoOrderLine } from './demo-fulfillment';

export type CartSnapshot = {
  revision: string | null;
  lines: Pick<DemoOrderLine, 'id' | 'quantity' | 'option'>[];
};
export type AssistantCartLine = DemoOrderLine & { name: string; limit: number };
export type CartCommand = {
  id: string; product_id: string; revision: string | null; expires_at: string;
  operation: 'add' | 'remove' | 'set_quantity'; line: AssistantCartLine | null;
};
export type CartReceipt = { status: 'applied' | 'stale' | 'rejected'; cart: CartSnapshot };

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const product = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validId = (value: unknown): value is string => typeof value === 'string' && value.length <= 128 && product.test(value);
const validQuantity = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10;
const validOption = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 80;

export function isCartSnapshot(value: unknown): value is CartSnapshot {
  if (!value || typeof value !== 'object') return false;
  const { revision, lines } = value as Partial<CartSnapshot>;
  if (!Array.isArray(lines) || lines.length > 20) return false;
  if (revision !== null && (typeof revision !== 'string' || !uuid.test(revision))) return false;
  if (revision === null && lines.length) return false;
  return lines.every((item) => item && validId(item.id) && validQuantity(item.quantity) && validOption(item.option))
    && new Set(lines.map((item) => item.id)).size === lines.length;
}

export function isCartCommand(value: unknown): value is CartCommand {
  if (!value || typeof value !== 'object') return false;
  const { id, product_id, revision, expires_at, operation, line } = value as Partial<CartCommand>;
  if (typeof id !== 'string' || !uuid.test(id) || !validId(product_id)
    || (revision !== null && (typeof revision !== 'string' || !uuid.test(revision)))
    || typeof expires_at !== 'string' || !Number.isFinite(Date.parse(expires_at))) return false;
  if (operation === 'remove') return line === null;
  return (operation === 'add' || operation === 'set_quantity') && Boolean(line && line.id === product_id
    && validQuantity(line.quantity) && validOption(line.option)
    && typeof line.name === 'string' && line.name.length > 0 && line.name.length <= 200
    && typeof line.price === 'number' && Number.isFinite(line.price) && line.price > 0
    && validQuantity(line.limit) && line.quantity <= line.limit);
}

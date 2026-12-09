'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { maxDemoOrderLines, type DemoOrderLine } from '../../lib/demo-fulfillment';

type CartLine = DemoOrderLine & { name: string; limit: number };
type Cart = { lines: CartLine[]; requestId: string };
const storageKey = 'shopcompass-demo-cart';
const emptyCart = { lines: [], requestId: '' };

function useCartState() {
  const [cart, setCart] = useState<Cart>(emptyCart);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null');
      if (typeof stored?.requestId === 'string' && Array.isArray(stored.lines)) setCart(stored);
    } catch {
      // The cart still works in memory when browser storage is unavailable.
    }
    setReady(true);
  }, []);

  function save(lines: CartLine[]) {
    const next = { lines, requestId: crypto.randomUUID() };
    setCart(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The current tab still retains the cart.
    }
  }

  function add(line: CartLine) {
    const existing = cart.lines.find(({ id }) => id === line.id);
    if (existing && (existing.option !== line.option || existing.price !== line.price)) {
      return 'Remove the existing selection from your cart before adding this option.';
    }
    const quantity = line.quantity + (existing?.quantity ?? 0);
    if (quantity > line.limit) return 'Your cart already has the maximum available quantity for this item.';
    if (!existing && cart.lines.length >= maxDemoOrderLines) return 'Your cart can hold up to 20 different products.';
    save(existing ? cart.lines.map((item) => item.id === line.id ? { ...line, quantity } : item) : [...cart.lines, line]);
    return 'Added to your cart.';
  }

  return { ...cart, ready, add, remove: (id: string) => save(cart.lines.filter((line) => line.id !== id)), clear: () => save([]) };
}

const CartContext = createContext<ReturnType<typeof useCartState> | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const cart = useCartState();
  return <CartContext.Provider value={cart}>{children}</CartContext.Provider>;
}

export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error('CartProvider is required.');
  return cart;
}

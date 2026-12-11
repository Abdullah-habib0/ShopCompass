'use client';

import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { isCartCommand, type AssistantCartLine, type CartCommand, type CartReceipt, type CartSnapshot } from '../../lib/assistant-cart';
import { maxDemoOrderLines } from '../../lib/demo-fulfillment';
import { assistantSessionVersion } from '../../lib/assistant-session';
import { cartOwnership } from '../../lib/cart-owner';

type Cart = { lines: AssistantCartLine[]; requestId: string; receipts?: Record<string, CartReceipt>; session?: string };
const storageKey = 'shopcompass-demo-cart';
const emptyCart: Cart = { lines: [], requestId: '' };

function readCart(fallback: Cart): Cart {
  const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
  // The in-memory fallback is checked too, so it cannot hand back a cart that was just removed.
  const saved: Cart = typeof stored?.requestId === 'string' && Array.isArray(stored.lines) ? stored : fallback;
  const session = assistantSessionVersion();
  const ownership = cartOwnership(saved.session, session);
  if (ownership === 'keep') return saved;
  if (ownership === 'adopt') return { ...saved, session };
  // Another account's cart is removed before anything, including the assistant, can read it.
  localStorage.removeItem(storageKey);
  return { ...emptyCart, session };
}

function cartSnapshot(cart: Cart): CartSnapshot {
  return { revision: cart.requestId || null, lines: cart.lines.map(({ id, quantity, option }) => ({ id, quantity, option })) };
}

function useCartState() {
  const [cart, setCart] = useState<Cart>(emptyCart);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    function sync(event?: StorageEvent) {
      if (event && event.key !== storageKey) return;
      try {
        setCart(readCart(emptyCart));
      } catch {
        // In-memory shopping remains available when local storage is blocked.
      }
    }
    sync();
    setReady(true);
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  // Sign-in and sign-out finish with a client-side navigation, so re-check whose cart this is.
  useEffect(() => {
    setCart((current) => {
      try { return readCart(current); } catch { return current; }
    });
  }, [pathname]);

  function syncCart() {
    try { return readCart(cart); } catch { return cart; }
  }

  function save(cartToSave: Cart, requireStorage = false) {
    const next = { ...cartToSave, session: assistantSessionVersion() };
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      if (requireStorage) return false;
    }
    setCart(next);
    return true;
  }

  function locked<T>(fn: () => T): Promise<T> {
    return navigator.locks ? navigator.locks.request(storageKey, fn) : Promise.resolve(fn());
  }

  function add(line: AssistantCartLine) {
    return locked(() => {
      const current = syncCart();
      const existing = current.lines.find(({ id }) => id === line.id);
      if (existing && (existing.option !== line.option || existing.price !== line.price)) {
        return 'Remove the existing selection from your cart before adding this option.';
      }
      const quantity = line.quantity + (existing?.quantity ?? 0);
      if (quantity > line.limit) return 'Your cart already has the maximum available quantity for this item.';
      if (!existing && current.lines.length >= maxDemoOrderLines) return 'Your cart can hold up to 20 different products.';
      const lines = existing ? current.lines.map((item) => item.id === line.id ? { ...line, quantity } : item) : [...current.lines, line];
      save({ ...current, lines, requestId: crypto.randomUUID() });
      return 'Added to your cart.';
    });
  }

  function apply(command: CartCommand): Promise<CartReceipt> {
    return locked(() => {
      const current = syncCart();
      const before = cartSnapshot(current);
      if (!isCartCommand(command)) return { status: 'rejected', cart: before };
      const existing = current.receipts?.[command.id];
      if (existing) return existing;
      if (command.revision !== before.revision) return { status: 'stale', cart: before };
      const lines = current.lines.filter(({ id }) => id !== command.product_id);
      if (command.line) lines.push(command.line);
      if (lines.length > maxDemoOrderLines) return { status: 'rejected', cart: before };
      const next = { lines, requestId: crypto.randomUUID() };
      const receipt = { status: 'applied' as const, cart: cartSnapshot(next) };
      const receipts = Object.fromEntries([...Object.entries(current.receipts ?? {}), [command.id, receipt]].slice(-20));
      return save({ ...next, receipts }, true) ? receipt : { status: 'rejected', cart: before };
    });
  }

  function updateLines(map: (lines: AssistantCartLine[]) => AssistantCartLine[]) {
    return locked(() => {
      const current = syncCart();
      save({ ...current, lines: map(current.lines), requestId: crypto.randomUUID() });
    });
  }

  return {
    ...cart, ready, add, apply, snapshot: () => cartSnapshot(syncCart()),
    remove: (id: string) => updateLines((lines) => lines.filter((line) => line.id !== id)),
    clear: () => updateLines(() => []),
    clearIfRevision: (revision: string) => locked(() => {
      const current = syncCart();
      if (current.requestId === revision) save({ ...current, lines: [], requestId: crypto.randomUUID() });
    }),
  };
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

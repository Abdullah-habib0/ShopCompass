'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Compass, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { money, type Stock } from '../../lib/catalog';
import { isCartCommand, type CartReceipt } from '../../lib/assistant-cart';
import { useCart } from '../cart/cart-session';

type Product = { id: string; name: string; price: number; stock: Stock };
type Message = { role: 'customer' | 'assistant'; text: string; products?: Product[]; href?: string };
type Proposal = { id: string; expires_at: string } & (
  { kind: 'order'; payload: { items: { id: string; name: string; quantity: number; option: string }[]; subtotal_usd: number } }
  | { kind: 'parcel'; payload: { references: string[]; destination: string } }
);
const threadKey = 'shopcompass-assistant-thread';

async function requestAssistant(path: string, method: string, body: object) {
  return fetch(`/api/assistant${path}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

export function LiveConversation({ onClose }: { onClose?: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [thread, setThread] = useState<string>();
  const [input, setInput] = useState('');
  const [proposal, setProposal] = useState<Proposal>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const cart = useCart();

  useEffect(() => {
    let active = true;
    setMessages([]);
    setThread(undefined);
    setProposal(undefined);
    setError('');
    setPending(false);
    if (pathname === '/sign-in') {
      sessionStorage.removeItem(threadKey);
      return;
    }
    const stored = sessionStorage.getItem(threadKey);
    if (!stored) return;
    setPending(true);
    void requestAssistant('/history', 'POST', { thread_id: stored }).then(async (response) => {
      if (!active) return;
      if (response.status === 404 || response.status === 401) {
        sessionStorage.removeItem(threadKey);
        return;
      }
      if (!response.ok) throw new Error();
      const history = await response.json();
      if (!active) return;
      setThread(stored);
      setMessages(history.messages);
      setProposal(history.proposal || undefined);
      if (history.cart_command) {
        const reply = await acknowledgeCart(stored, history.cart_command);
        if (active && reply) setMessages((current) => [...current, { role: 'assistant', text: reply }]);
      }
    }).catch(() => { if (active) setError('Your conversation could not be loaded.'); })
      .finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [pathname]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, pending]);

  async function acknowledgeCart(threadId: string, command: unknown) {
    if (!isCartCommand(command)) throw new Error('Invalid cart request.');
    const receipt: CartReceipt = await cart.apply(command);
    const response = await requestAssistant('/cart-ack', 'POST', {
      thread_id: threadId, command_id: command.id, ...receipt,
    });
    if (!response.ok) throw new Error('The cart result could not be confirmed.');
    const result = await response.json();
    return typeof result.reply === 'string' ? result.reply : '';
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = input.trim();
    if (!message || pending) return;
    setPending(true);
    setError('');
    try {
      const response = await requestAssistant('', 'POST', { message, thread_id: thread, cart: cart.snapshot() });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 404) clear();
        setError(result.detail || 'The assistant could not answer. Try again.');
        return;
      }
      setThread(result.thread_id);
      sessionStorage.setItem(threadKey, result.thread_id);
      setInput('');
      setMessages((current) => [...current, { role: 'customer', text: message }]);
      setProposal(result.proposal || undefined);
      const reply = result.cart_command ? await acknowledgeCart(result.thread_id, result.cart_command) : result.reply;
      if (reply) setMessages((current) => [...current, { role: 'assistant', text: reply, products: result.products }]);
    } catch {
      setError('The assistant could not answer. Try again.');
    } finally {
      setPending(false);
    }
  }

  async function confirmProposal() {
    if (!proposal || !thread || pending) return;
    setPending(true);
    setError('');
    try {
      const response = await requestAssistant('/confirm', 'POST', {
        thread_id: thread, proposal_id: proposal.id, cart_revision: cart.snapshot().revision,
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.detail || 'The action could not be confirmed. Try again.');
        return;
      }
      if (result.cleared_cart_revision) await cart.clearIfRevision(result.cleared_cart_revision);
      setProposal(undefined);
      setMessages((current) => [...current, { role: 'assistant', text: result.reply, href: result.href }]);
    } catch {
      setError('The action could not be confirmed. Try again.');
    } finally {
      setPending(false);
    }
  }

  function clear() {
    sessionStorage.removeItem(threadKey);
    setThread(undefined);
    setProposal(undefined);
    setMessages([]);
    setError('');
    setPending(false);
  }

  async function deleteChat() {
    if (!thread || pending) return;
    setPending(true);
    try {
      const result = await requestAssistant('', 'DELETE', { thread_id: thread });
      if (result.ok || result.status === 404) clear();
      else setError('Your conversation could not be deleted.');
    } catch {
      setError('Your conversation could not be deleted.');
    } finally {
      setPending(false);
    }
  }

  return <section className="assistant-panel" aria-label="ShopCompass Assistant">
    <header className="assistant-top">
      <span className="assistant-avatar"><Compass size={22} /></span><div><h2>ShopCompass Assistant</h2></div>
      <button type="button" className="icon-button new-chat" onClick={clear} disabled={pending} aria-label="New chat"><RotateCcw size={18} /></button>
      {thread && <button type="button" className="icon-button" onClick={deleteChat} disabled={pending} aria-label="Delete chat"><Trash2 size={18} /></button>}
      {onClose && <button type="button" className="icon-button" onClick={onClose} aria-label="Close assistant"><X size={21} /></button>}
    </header>
    <div ref={log} className="assistant-messages" role="log" aria-live="polite" aria-label="Conversation">
      {!messages.length && <div className="assistant-welcome"><h3>What can I help you find?</h3><p>Ask about products, your cart, or tracking.</p></div>}
      {messages.map(({ role, text, products, href }, index) => <div key={index} className={role === 'customer' ? 'user-message' : 'assistant-bubble'}>
        <p>{text}</p>
        {href && /^\/orders\/SCP?-\d{6}-(?:\d{4}|[A-F0-9]{16})$/.test(href) && <Link href={href} onClick={onClose}>View details</Link>}
        {Boolean(products?.length) && <ul>{products?.map((product) => <li key={product.id}>
          <Link href={`/products/${product.id}`} onClick={onClose}>{product.name}</Link> · {money(product.price)} · {product.stock}
        </li>)}</ul>}
      </div>)}
      {proposal && <section className="assistant-bubble" aria-label="Action confirmation">
        <strong>{proposal.kind === 'order' ? 'Review your order' : 'Review your parcel'}</strong>
        {proposal.kind === 'order' ? <>
          <ul>{proposal.payload.items.map((item) => <li key={item.id}>{item.quantity} × {item.name} · {item.option}</li>)}</ul>
          <p>Items subtotal {money(proposal.payload.subtotal_usd)} USD</p>
          <p>No payment is collected.</p>
        </> : <>
          <ul>{proposal.payload.references.map((reference) => <li key={reference}>{reference}</li>)}</ul>
          <p>Destination {proposal.payload.destination}</p>
        </>}
        <button className="button primary" type="button" onClick={confirmProposal} disabled={pending}>
          {proposal.kind === 'order' ? 'Confirm order' : 'Confirm parcel'}
        </button>
      </section>}
      {pending && <p role="status">Working on your request…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <form className="assistant-form" onSubmit={send}>
      <div><input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask ShopCompass"
        aria-label="Message ShopCompass" maxLength={2000} />
        <button type="submit" className="button primary" aria-label="Send message" disabled={pending || !input.trim() || !cart.ready}><Send size={19} /></button></div>
    </form>
  </section>;
}

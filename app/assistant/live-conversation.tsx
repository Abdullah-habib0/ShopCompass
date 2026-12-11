'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Compass, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { money } from '../../lib/catalog';
import { isCartCommand, type CartReceipt } from '../../lib/assistant-cart';
import { assistantStreamType, AssistantRequestError, readAssistantReply } from '../../lib/assistant-stream';
import { useCart } from '../cart/cart-session';
import { LiveAnswer, TypingDots, type LiveMessage } from './live-answer';

type Proposal = { id: string; expires_at: string } & (
  { kind: 'order'; payload: { items: { id: string; name: string; quantity: number; option: string }[]; subtotal_usd: number } }
  | { kind: 'parcel'; payload: { references: string[]; destination: string } }
);
type ChatResult = {
  thread_id: string;
  reply: string;
  products?: LiveMessage['products'];
  orders?: LiveMessage['orders'];
  proposal?: Proposal | null;
  cart_command?: unknown;
};
type CartRecovery = { thread: string; command: unknown };
const threadKey = 'shopcompass-assistant-thread';

async function requestAssistant(path: string, method: string, body: object, signal?: AbortSignal) {
  return fetch(`/api/assistant${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: path === '' && method === 'POST' ? assistantStreamType : 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
}

export function LiveConversation({ isOpen, onClose }: { isOpen: boolean; onClose?: () => void }) {
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [thread, setThread] = useState<string>();
  const [input, setInput] = useState('');
  const [proposal, setProposal] = useState<Proposal>();
  const [pending, setPending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [cartRecovery, setCartRecovery] = useState<CartRecovery>();
  const [draftReply, setDraftReply] = useState('');
  const [error, setError] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const sendRequest = useRef<AbortController | null>(null);
  const recoveryRequest = useRef<AbortController | null>(null);
  const isAccountPage = usePathname() === '/sign-in';
  const cart = useCart();
  const busy = pending || loadingHistory || Boolean(cartRecovery);

  useEffect(() => {
    if (isAccountPage) {
      clear();
      setLoadingHistory(false);
      return;
    }
    const stored = sessionStorage.getItem(threadKey);
    if (!stored) {
      setLoadingHistory(false);
      return;
    }
    const controller = new AbortController();
    setLoadingHistory(true);

    async function restoreHistory(threadId: string) {
      if (controller.signal.aborted) return;
      try {
        const response = await requestAssistant('/history', 'POST', { thread_id: threadId }, controller.signal);
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          sessionStorage.removeItem(threadKey);
          return;
        }
        if (response.status === 401) {
          // The session could not be verified, which may be temporary: keep the conversation.
          setThread(threadId);
          setError('Sign in again to continue.');
          return;
        }
        if (!response.ok) throw new AssistantRequestError(response.status, 'History request failed.');
        const history = await response.json();
        if (controller.signal.aborted) return;
        setThread(threadId);
        setMessages(history.messages);
        setProposal(history.proposal || undefined);
        if (history.cart_command) setCartRecovery({ thread: threadId, command: history.cart_command });
      } catch (cause) {
        if (controller.signal.aborted) return;
        console.error('[assistant] Conversation history could not be loaded.', cause);
        setError('Your conversation could not be loaded.');
      } finally {
        if (!controller.signal.aborted) setLoadingHistory(false);
      }
    }

    // React may replay mount effects in development before the request needs to start.
    queueMicrotask(() => void restoreHistory(stored));
    return () => controller.abort();
  }, [isAccountPage]);

  useEffect(() => {
    if (!isOpen || !cartRecovery || recoveryRequest.current) return;
    const controller = new AbortController();
    recoveryRequest.current = controller;
    setCartRecovery(undefined);
    setPending(true);
    void acknowledgeCart(cartRecovery.thread, cartRecovery.command, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setProposal(result.proposal || undefined);
      if (result.reply) setMessages((current) => [...current, { role: 'assistant', text: result.reply }]);
    }).catch((cause) => {
      if (controller.signal.aborted) return;
      console.error('[assistant] Cart recovery could not be confirmed.', cause);
      setError('The cart result could not be confirmed.');
    }).finally(() => {
      if (recoveryRequest.current === controller) recoveryRequest.current = null;
      if (!controller.signal.aborted) setPending(false);
    });
  }, [isOpen, cartRecovery]);

  useEffect(() => () => {
    sendRequest.current?.abort();
    recoveryRequest.current?.abort();
  }, [isAccountPage]);

  useEffect(() => {
    if (isOpen && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [isOpen, messages, pending, draftReply]);

  async function acknowledgeCart(threadId: string, command: unknown, signal?: AbortSignal): Promise<ChatResult> {
    if (!isCartCommand(command)) throw new Error('Invalid cart request.');
    signal?.throwIfAborted();
    const receipt: CartReceipt = await cart.apply(command);
    const response = await requestAssistant('/cart-ack', 'POST', {
      thread_id: threadId, command_id: command.id, ...receipt,
    }, signal);
    if (!response.ok) throw new Error(`The cart result could not be confirmed (status ${response.status}).`);
    return response.json();
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = input.trim();
    if (!message || busy || sendRequest.current) return;
    const controller = new AbortController();
    sendRequest.current = controller;
    setInput('');
    setMessages((current) => [...current, { role: 'customer', text: message }]);
    setDraftReply('');
    setPending(true);
    setError('');
    try {
      const response = await requestAssistant('', 'POST', {
        message, thread_id: thread, cart: cart.snapshot(),
      }, controller.signal);
      const result = await readAssistantReply<ChatResult>(response, (text) => {
        if (!controller.signal.aborted) setDraftReply((current) => text === null ? '' : current + text);
      });
      if (controller.signal.aborted) return;
      setThread(result.thread_id);
      sessionStorage.setItem(threadKey, result.thread_id);
      if (result.cart_command) setProposal(undefined);
      const answer = result.cart_command
        ? await acknowledgeCart(result.thread_id, result.cart_command, controller.signal) : result;
      if (controller.signal.aborted) return;
      setProposal(answer.proposal || undefined);
      if (answer.reply) {
        setMessages((current) => [...current, { role: 'assistant', text: answer.reply, products: answer.products, orders: answer.orders }]);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('[assistant] Message could not be answered.', error);
      if (error instanceof AssistantRequestError && error.status === 404) {
        clear();
        setInput((current) => current || message);
      }
      setError(error instanceof AssistantRequestError ? error.message : 'The assistant could not answer. Try again.');
    } finally {
      if (sendRequest.current === controller) sendRequest.current = null;
      if (!controller.signal.aborted) {
        setDraftReply('');
        setPending(false);
      }
    }
  }

  async function confirmProposal() {
    if (!proposal || !thread || busy) return;
    setPending(true);
    setError('');
    try {
      const response = await requestAssistant('/confirm', 'POST', {
        thread_id: thread, proposal_id: proposal.id, cart_revision: cart.snapshot().revision,
      });
      const result = await response.json();
      if (!response.ok) {
        console.error('[assistant] Proposal confirmation was rejected.', { status: response.status, detail: result.detail });
        setError(result.detail || 'The action could not be confirmed. Try again.');
        return;
      }
      if (result.cleared_cart_revision) await cart.clearIfRevision(result.cleared_cart_revision);
      setProposal(undefined);
      setMessages((current) => [...current, { role: 'assistant', text: result.reply, href: result.href }]);
    } catch (cause) {
      console.error('[assistant] Proposal could not be confirmed.', cause);
      setError('The action could not be confirmed. Try again.');
    } finally {
      setPending(false);
    }
  }

  async function cancelReview() {
    if (!proposal || !thread || busy) return;
    setPending(true);
    setError('');
    try {
      const response = await requestAssistant('/cancel-review', 'POST', {
        thread_id: thread, proposal_id: proposal.id,
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.detail || 'The review could not be cancelled. Try again.');
        return;
      }
      setProposal(undefined);
      setMessages((current) => [...current, { role: 'assistant', text: result.reply }]);
    } catch {
      setError('The review could not be cancelled. Try again.');
    } finally {
      setPending(false);
    }
  }

  function clear() {
    sessionStorage.removeItem(threadKey);
    setThread(undefined);
    setProposal(undefined);
    setCartRecovery(undefined);
    setMessages([]);
    setError('');
    setDraftReply('');
    setPending(false);
  }

  async function deleteChat() {
    if (!thread || busy) return;
    setPending(true);
    try {
      const result = await requestAssistant('', 'DELETE', { thread_id: thread });
      if (result.ok || result.status === 404) clear();
      else {
        console.error('[assistant] Conversation could not be deleted.', { status: result.status });
        setError('Your conversation could not be deleted.');
      }
    } catch (cause) {
      console.error('[assistant] Conversation could not be deleted.', cause);
      setError('Your conversation could not be deleted.');
    } finally {
      setPending(false);
    }
  }

  return <section className="assistant-panel" aria-label="ShopCompass Assistant">
    <header className="assistant-top">
      <span className="assistant-avatar"><Compass size={22} /></span><div><h2>ShopCompass Assistant</h2></div>
      <button type="button" className="icon-button new-chat" onClick={clear} disabled={busy} aria-label="New chat"><RotateCcw size={18} /></button>
      {thread && <button type="button" className="icon-button" onClick={deleteChat} disabled={busy} aria-label="Delete chat"><Trash2 size={18} /></button>}
      {onClose && <button type="button" className="icon-button" onClick={onClose} aria-label="Close assistant"><X size={21} /></button>}
    </header>
    <div ref={log} className="assistant-messages" role="log" aria-live="polite" aria-label="Conversation">
      {loadingHistory && <span className="sr-only" role="status">Loading conversation</span>}
      {!loadingHistory && !messages.length && <div className="assistant-welcome"><h3>What can I help you find?</h3><p>Ask about products, your cart, or tracking.</p></div>}
      {messages.map((message, index) => <LiveAnswer key={index} message={message} onNavigate={onClose} />)}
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
        <div className="assistant-review-actions">
          <button className="button secondary" type="button" onClick={cancelReview} disabled={busy}>Cancel</button>
          <button className="button primary" type="button" onClick={confirmProposal} disabled={busy}>
            {proposal.kind === 'order' ? 'Confirm order' : 'Confirm parcel'}
          </button>
        </div>
      </section>}
      {draftReply ? <div aria-live="off"><LiveAnswer message={{ role: 'assistant', text: draftReply }} /></div>
        : pending && <TypingDots />}
      {error && <p role="alert">{error}</p>}
    </div>
    <form className="assistant-form" onSubmit={send}>
      <div><input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask ShopCompass"
        aria-label="Message ShopCompass" maxLength={2000} />
        <button type="submit" className="button primary" aria-label="Send message" disabled={busy || !input.trim() || !cart.ready}><Send size={19} /></button></div>
    </form>
  </section>;
}

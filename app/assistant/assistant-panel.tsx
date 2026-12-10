'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Compass, LoaderCircle, RotateCcw, Send, X } from 'lucide-react';
import { assistantActivity, assistantAnswer, customerSuggestions, guestSuggestions, type AssistantAnswer } from '../../lib/assistant';
import { money, photo } from '../../lib/catalog';
import { getTrackingEvents, getOrders } from '../../lib/orders';
import { destinations } from '../../lib/shipping';
import { useDemoSession, type DemoRole } from '../demo-session';
import { OrderStatus, TrackingTimeline } from '../order-ui';
import { StockChip } from '../product-card';
import { LiveConversation } from './live-conversation';
import { assistantSessionVersion } from '../../lib/assistant-session';

type Turn = { question: string; time: string; answer?: AssistantAnswer };
type Scenario = { prompt: string; expired?: boolean; delay?: number };

function Answer({ answer, onNavigate, retry }: { answer: AssistantAnswer; onNavigate?: () => void; retry: () => void }) {
  return <div className="assistant-bubble">
    <p>{answer.text}</p>
    {Boolean(answer.products?.length) && <div className="assistant-products">{answer.products?.map((product) => <article key={product.id}>
      <img src={photo(product.image)} alt="" width={96} height={72} /><div><strong>{product.name}</strong><b>{money(product.price)}</b><StockChip stock={product.stock} />
        <Link href={`/products/${product.id}`} aria-label={`View ${product.name}`} onClick={onNavigate}>View</Link></div>
    </article>)}</div>}
    {answer.service && <section className="assistant-result"><strong>{answer.service.name} · {money(answer.service.price)} USD</strong><p>{answer.service.includes}</p><Link href={`/services#${answer.service.id}`} onClick={onNavigate}>Service details</Link></section>}
    {answer.policy && <Link href={`/help#${answer.policy.id}`} className="assistant-source" onClick={onNavigate}>{answer.policy.topic} policy, section {answer.policy.number}</Link>}
    {answer.order && <section className="assistant-result"><div className="assistant-order-title"><code>{answer.order.reference}</code><OrderStatus status={answer.order.status} /></div>
      <TrackingTimeline events={getTrackingEvents(answer.order).slice(-3)} compact />
      <Link href={`/orders/${answer.order.reference}?demo=1`} onClick={onNavigate}>View tracking</Link>
    </section>}
    {answer.quote && <section className="assistant-result"><div className="assistant-order-title"><strong>{money(answer.quote.lines[0].price)} USD</strong><span className="source-badge">Estimated rate</span></div><p>{answer.quote.lines[0].name} · {answer.quote.lines[0].eta}</p></section>}
    {answer.link && <Link className="assistant-source" href={answer.link.href} onClick={onNavigate}>{answer.link.label}</Link>}
    {answer.retry && <button type="button" className="button secondary" onClick={retry}>Try again</button>}
  </div>;
}

function Conversation({ role, expired, onClose, scenario }: { role: DemoRole; expired: boolean; onClose?: () => void; scenario?: Scenario }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState('');
  const [activity, setActivity] = useState('');
  const [followup, setFollowup] = useState<AssistantAnswer['followup']>();
  const timer = useRef<number | undefined>(undefined);
  const messages = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const suggestions = role === 'Guest' ? guestSuggestions : customerSuggestions;

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [turns, activity]);

  function queue(prompt: string, options: { retryAt?: number; pending?: AssistantAnswer['followup']; forceExpired?: boolean; delay?: number } = {}) {
    const time = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(new Date());
    if (options.retryAt === undefined) setTurns((previous) => [...previous, { question: prompt, time }]);
    setActivity(assistantActivity(prompt, options.pending));
    timer.current = window.setTimeout(() => {
      const answer = assistantAnswer(prompt, role, expired || options.forceExpired === true, options.pending, options.retryAt !== undefined);
      setTurns((previous) => previous.map((turn, index) => index === (options.retryAt ?? previous.length - 1) ? { ...turn, answer } : turn));
      setFollowup(answer.followup);
      setActivity('');
      timer.current = undefined;
    }, options.delay ?? 700);
  }

  useEffect(() => {
    if (!scenario) return;
    const start = window.setTimeout(() => queue(scenario.prompt, { forceExpired: scenario.expired, delay: scenario.delay }), 0);
    return () => window.clearTimeout(start);
  }, []);

  function send(prompt: string) {
    const question = prompt.trim().slice(0, 300);
    if (!question || timer.current !== undefined) return;
    setInput('');
    queue(question, { pending: followup });
  }

  function reset() {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setTurns([]);
    setInput('');
    setActivity('');
    setFollowup(undefined);
    field.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(input);
  }

  const exampleOrder = role !== 'Guest' ? getOrders(role)[0].reference : '';
  return <section className="assistant-panel" aria-label="ShopCompass Assistant">
    <header className="assistant-top"><span className="assistant-avatar"><Compass size={22} /></span><div><h2>ShopCompass Assistant</h2></div>
      <button type="button" className="icon-button new-chat" onClick={reset} aria-label="New chat" title="New chat"><RotateCcw size={18} /><span>New chat</span></button>
      {onClose && <button type="button" className="icon-button" onClick={onClose} aria-label="Close assistant"><X size={21} /></button>}
    </header>
    <div ref={messages} className="assistant-messages" role="log" aria-live="polite" aria-label="Conversation">
      {!turns.length && <div className="assistant-welcome"><span className="assistant-avatar"><Compass size={23} /></span><h3>What can I help you find?</h3><p>Ask about products, warehouse services, or shipping.</p>
        <div className="assistant-suggestions">{suggestions.map((suggestion) => {
          const label = suggestion.replace('SC-261128-0042', exampleOrder || 'SC-261128-0042');
          return <button type="button" key={suggestion} onClick={() => send(label)}>{label}</button>;
        })}</div>
      </div>}
      {turns.map((turn, index) => <div className="assistant-turn" key={index}>
        <div className="user-message"><p>{turn.question}</p><small>{turn.time}</small></div>
        {turn.answer && <Answer answer={turn.answer} onNavigate={onClose} retry={() => {
          if (timer.current !== undefined) return;
          setTurns((previous) => previous.map((entry, position) => position === index ? { ...entry, answer: undefined } : entry));
          queue(turn.question, { retryAt: index });
        }} />}
      </div>)}
      {activity && <div className="assistant-bubble assistant-loading" role="status"><span className="typing-dots" aria-hidden="true"><i /><i /><i /></span><p><LoaderCircle size={15} /> {activity}</p></div>}
      {!activity && followup && <div className="assistant-suggestions">
        {followup === 'order' && exampleOrder && <button type="button" onClick={() => send(exampleOrder)}>{exampleOrder}</button>}
        {followup === 'destination' && Object.keys(destinations).map((destination) => <button type="button" key={destination} onClick={() => send(destination)}>{destination}</button>)}
      </div>}
    </div>
    <form className="assistant-form" onSubmit={submit}>
      <div><input ref={field} value={input} onChange={(event) => setInput(event.target.value)} placeholder={followup === 'order' ? 'Enter an order number' : followup === 'destination' ? 'Enter a destination' : 'Ask about products or orders'} aria-label="Message ShopCompass" maxLength={300} /><button type="submit" className="button primary" aria-label="Send message" disabled={Boolean(activity) || !input.trim()}><Send size={19} /></button></div>
      <p>I can look things up, but I can't buy, pay, cancel, or change your account.</p>
    </form>
  </section>;
}

export function AssistantDock({ live }: { live: boolean }) {
  const { role, expired } = useDemoSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [sessionVersion, setSessionVersion] = useState<string | null>(null);

  function syncSession() {
    if (live) setSessionVersion(assistantSessionVersion());
  }

  function open() {
    if (dialog.current && !dialog.current.open) {
      syncSession();
      setOpen(true);
      dialog.current.showModal();
    }
  }
  function close() { dialog.current?.close(); }
  useEffect(() => {
    syncSession();
    window.addEventListener('focus', syncSession);
    window.addEventListener('shopcompass:chat', open);
    return () => {
      window.removeEventListener('focus', syncSession);
      window.removeEventListener('shopcompass:chat', open);
    };
  }, [live]);
  return <>
    <button type="button" className="chat-button" aria-label="Open shopping assistant" onClick={open}><Compass size={22} /><span>Ask ShopCompass</span></button>
    <dialog ref={dialog} className="assistant-dialog" aria-label="ShopCompass Assistant" onClose={() => setOpen(false)}>
      {live
        ? sessionVersion !== null && <LiveConversation key={sessionVersion} isOpen={isOpen} onClose={close} />
        : <Conversation key={`${role}:${expired}`} role={role} expired={expired} onClose={close} />}
    </dialog>
  </>;
}

const previewScenarios = [
  ['Welcome', ''], ['Product results', 'Find a keyboard under $70'], ['Service answer', 'What does quality inspection cost?'],
  ['Policy answer', 'How does shipping work?'], ['Order status', 'Where is order SC-261128-0042?'], ['Shipping estimate', 'Estimate shipping to Dubai'],
  ['Favorites', 'Show my favorites'], ['Loading state', 'Find a keyboard under $70'], ['Missing order number', 'Where is my order?'],
  ['No results found', 'Find a titanium trombone'], ['Sign-in required', 'Where is my order?'],
  ['Expired session', 'Where is my order?'], ['Tracking service failure', 'Tracking failure for SC-261128-0042'],
  ['Unsupported link', 'https://example.com/keyboard'], ['Read-only handoff', 'Buy this item'],
] as const;

export function AssistantPreview() {
  const { role, expired } = useDemoSession();
  const [index, setIndex] = useState(0);
  const selected = previewScenarios[index];
  const demoRole = index === 10 ? 'Guest' : role === 'Guest' && [4, 5, 6, 8, 12].includes(index) ? 'Test Customer A' : role;
  const prompt = demoRole === 'Test Customer B' ? selected[1].replace('SC-261128-0042', getOrders(demoRole)[0].reference) : selected[1];
  return <div className="assistant-preview">
    <label className="field">Conversation<select value={index} onChange={(event) => setIndex(Number(event.target.value))}>
      {previewScenarios.map(([label], position) => <option key={label} value={position}>{label}</option>)}
    </select></label>
    <Conversation key={`${index}:${demoRole}:${expired}`} role={demoRole} expired={expired} scenario={prompt ? { prompt, expired: index === 11, delay: index === 7 ? 4200 : undefined } : undefined} />
  </div>;
}

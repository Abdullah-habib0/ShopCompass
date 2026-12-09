'use client';

import Link from 'next/link';
import { createContext, useContext, useEffect, useState } from 'react';
import { LockKeyhole } from 'lucide-react';

export const roles = ['Guest', 'Test Customer A', 'Test Customer B'] as const;
export type DemoRole = typeof roles[number];
export type DemoCustomer = Exclude<DemoRole, 'Guest'>;

const sessionKey = 'shopcompass-demo-session';
const ttl = 30 * 60 * 1000;
type Session = { role: DemoRole; expiresAt: number; expired: boolean };
const guest: Session = { role: 'Guest', expiresAt: 0, expired: false };
const expiredSession: Session = { ...guest, expired: true };
const DemoContext = createContext<null | { role: DemoRole; ready: boolean; expired: boolean; selectRole: (role: DemoRole) => void }>(null);

function readSession(): Session {
  try {
    const stored = localStorage.getItem(sessionKey);
    if (!stored) {
      const legacyRole = localStorage.getItem('shopcompass-preview-role');
      if (legacyRole === 'Test Customer A' || legacyRole === 'Test Customer B') {
        const migrated = { role: legacyRole, expiresAt: Date.now() + ttl, expired: false } as const;
        localStorage.removeItem('shopcompass-preview-role');
        localStorage.setItem(sessionKey, JSON.stringify(migrated));
        return migrated;
      }
      return guest;
    }
    const parsed: Partial<Session> = JSON.parse(stored);
    if (parsed.expired) return expiredSession;
    if ((parsed.role !== 'Test Customer A' && parsed.role !== 'Test Customer B') || typeof parsed.expiresAt !== 'number') return guest;
    return parsed.expiresAt > Date.now() ? { role: parsed.role, expiresAt: parsed.expiresAt, expired: false } : expiredSession;
  } catch {
    return guest;
  }
}

export function DemoSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session>(guest);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const restore = () => setSession(readSession());
    restore();
    setReady(true);
    window.addEventListener('storage', restore);
    return () => window.removeEventListener('storage', restore);
  }, []);

  useEffect(() => {
    if (!session.expiresAt) return;
    const timer = window.setTimeout(() => setSession(expiredSession), Math.max(0, session.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session.expiresAt]);

  function selectRole(role: DemoRole) {
    const next = role === 'Guest' ? guest : { role, expiresAt: Date.now() + ttl, expired: false };
    setSession(next);
    try { localStorage.setItem(sessionKey, JSON.stringify(next)); } catch { /* Preview still works in the current tab. */ }
  }

  return <DemoContext.Provider value={{ role: session.role, expired: session.expired, ready, selectRole }}>{children}</DemoContext.Provider>;
}

export function useDemoSession() {
  const session = useContext(DemoContext);
  if (!session) throw new Error('DemoSessionProvider is required.');
  return session;
}

export function AccountNotice({ feature, destination, expired, demo = true }: { feature: string; destination: string; expired?: boolean; demo?: boolean }) {
  const query = new URLSearchParams({ next: destination });
  if (demo) query.set('demo', '1');
  if (expired) query.set('expired', '1');
  return <section className="empty-state account-notice"><LockKeyhole size={29} />
    <h2>{expired ? 'Your session expired' : `Sign in to see your ${feature}`}</h2><p>{demo ? 'Use a test customer to view sample account information.' : 'Sign in with the email and password for your ShopCompass account.'}</p>
    <Link className="button primary" href={`/sign-in?${query}`}>{expired ? 'Sign in again' : 'Sign in'}</Link>
  </section>;
}

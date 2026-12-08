'use client';

import { useRef, useState } from 'react';
import { Heart, SlidersHorizontal, X } from 'lucide-react';

export function AskAssistantButton() {
  return <button className="button assistant-cta" type="button" onClick={() => window.dispatchEvent(new Event('shopcompass:chat'))}>Ask ShopCompass</button>;
}

export function FavoriteButton() {
  return <button className="favorite-button" aria-label="View demo favorites" type="button" onClick={() => window.dispatchEvent(new Event('shopcompass:favorites'))}><Heart size={18} /></button>;
}

export function FilterSheet({ children }: { children: React.ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  return <div className="mobile-filters">
    <button className="button secondary" type="button" onClick={() => dialogRef.current?.showModal()}><SlidersHorizontal size={18} /> Filters</button>
    <dialog ref={dialogRef} className="filter-sheet" aria-labelledby="filter-heading">
      <div className="dialog-heading"><h2 id="filter-heading">Filters</h2><button className="icon-button" type="button" onClick={() => dialogRef.current?.close()} aria-label="Close filters"><X size={21} /></button></div>
      {children}
    </dialog>
  </div>;
}

export function PriceRange({ initial }: { initial: number }) {
  const [value, setValue] = useState(initial);
  return <fieldset><legend>Price range</legend><label className="range-label">
    <span>Up to <strong>${value}</strong></span>
    <input name="max" type="range" min="10" max="150" step="1" value={value} onChange={(event) => setValue(Number(event.target.value))} />
    <span className="range-ends"><span>$10</span><span>$150</span></span>
  </label></fieldset>;
}

export function ToastExample() {
  const [visible, setVisible] = useState(false);
  return <><button type="button" className="button secondary" onClick={() => setVisible((value) => !value)}>{visible ? 'Dismiss toast' : 'Show toast'}</button><span role="status">{visible && <span className="toast">Filters applied</span>}</span></>;
}

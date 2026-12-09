'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Camera, Check, Copy, Heart, Minus, Plus, ShoppingBag, Star, Truck } from 'lucide-react';
import { money, photo, soldCount, type Product } from '../../../lib/catalog';
import { services } from '../../../lib/services';
import { StockChip } from '../../product-card';
import { useCart } from '../../cart/cart-session';

const tabs = ['Description', 'Specs', 'Policies'] as const;
const gallery = ['Full product', 'Close-up', 'Detail crop'] as const;
const colorsByCategory = {
  Fashion: ['Sand', 'Olive', 'Charcoal'],
  Sneakers: ['Ivory', 'Sand', 'Charcoal'],
  Electronics: ['Original', 'Graphite', 'Blush'],
  Home: ['Oat', 'Sage', 'Charcoal'],
  Beauty: ['Amber'],
  Collectibles: ['Cream', 'Sand'],
};
const swatches = { Original: '#899572', Sand: '#c2ad8f', Olive: '#697357', Charcoal: '#3d403d', Ivory: '#eee7d7', Graphite: '#505254', Blush: '#dca8ac', Oat: '#ddd1bc', Sage: '#93a08b', Amber: '#a36228', Cream: '#e5d9c1' };

export function ProductDetail({ item, favoriteAction }: { item: Product; favoriteAction?: React.ReactNode }) {
  const cart = useCart();
  const colors = colorsByCategory[item.category] as (keyof typeof swatches)[];
  const sizes = item.category === 'Sneakers' ? ['EU 38', 'EU 39', 'EU 40', 'EU 41', 'EU 42'] : item.id === 'ridge-jacket' ? ['S', 'M', 'L', 'XL'] : ['One size'];
  const [view, setView] = useState(0);
  const [color, setColor] = useState(colors[0]);
  const [size, setSize] = useState(sizes[0]);
  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState<typeof tabs[number]>('Description');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyFallback, setCopyFallback] = useState(false);
  const shareCode = `SC-P-${item.id.toUpperCase()}`;
  const originalCurrency = item.source === 'Lotus Market' ? ['JPY', 150] as const : item.source === 'Kite Direct' ? ['CNY', 7.2] as const : ['KRW', 1370] as const;
  const originalPrice = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(item.price * originalCurrency[1]);
  const unavailable = item.stock === 'Out of stock';
  const limit = item.stock === 'Low stock' ? 2 : 10;

  async function copyShareCode() {
    try {
      await navigator.clipboard.writeText(shareCode);
      setCopied(true);
    } catch {
      setCopyFallback(true);
    }
  }

  return <>
    <div className="detail-grid">
      <section className="gallery" aria-label="Product photos">
        <div className={`gallery-main gallery-view-${view}`}><img src={photo(item.image)} alt={`${item.name}, ${gallery[view].toLowerCase()}`} width={384} height={384} /></div>
        <div className="gallery-thumbnails">{gallery.map((label, index) => <button type="button" key={label} className={`gallery-view-${index}`} aria-label={label} aria-pressed={view === index} onClick={() => setView(index)}><img src={photo(item.image)} alt="" width={80} height={80} /></button>)}</div>
        {item.option && <p className="product-meta">Photos show the base product.</p>}
      </section>
      <div className="detail-copy">
        <span className="source-badge">{item.source}</span>
        <h1>{item.name}</h1>
        <div className="product-id"><code>{shareCode}</code><button type="button" className="text-link" onClick={copyShareCode}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy share code'}</button></div>
        {copyFallback && <input aria-label="Share code" readOnly value={shareCode} onFocus={(event) => event.target.select()} />}
        <p className="product-meta"><Star size={15} aria-hidden="true" /> {item.rating.toFixed(1)} · {soldCount(item.sold)} sold</p>
        <div className="detail-price"><div className="prices"><strong>{money(item.price)}</strong>{item.original && <del>{money(item.original)}</del>}<span>USD</span></div><p>Approx. {originalCurrency[0]} {originalPrice} at demo rates</p></div>
        <StockChip stock={item.stock} />
        {item.option ? <div className="variant-group">
          <h2>Listing option</h2><p>{item.option.label}</p>
          <Link className="text-link" href={`/products/${item.option.baseId}`}>View base product</Link>
        </div> : <>
          <div className="variant-group"><h2>Color <span>{color}</span></h2><div>{colors.map((value, index) => <button type="button" key={value} className="variant-color" style={{ '--swatch': swatches[value] } as React.CSSProperties} aria-label={value} aria-pressed={color === value} disabled={unavailable || (index === 2 && item.stock === 'Low stock')} onClick={() => setColor(value)} />)}</div></div>
          <div className="variant-group"><h2>Size</h2><div>{sizes.map((value, index) => <button type="button" key={value} className="size-chip" aria-pressed={size === value} onClick={() => setSize(value)} disabled={unavailable || (index === sizes.length - 1 && sizes.length > 1)}>{value}</button>)}</div></div>
        </>}
        <div className="variant-group"><h2>Quantity</h2><div className="quantity-control"><button type="button" onClick={() => setQuantity(quantity - 1)} disabled={quantity <= 1} aria-label="Decrease quantity"><Minus size={17} /></button><output aria-label="Quantity">{quantity}</output><button type="button" onClick={() => setQuantity(quantity + 1)} disabled={unavailable || quantity >= limit} aria-label="Increase quantity"><Plus size={17} /></button></div></div>
        <div className="detail-action-bar">
          <button className="button primary" type="button" disabled={unavailable || !cart.ready} onClick={() => setNotice(cart.add({
            id: item.id, name: item.name, price: item.price, quantity, limit, option: item.option?.label ?? `${color} · ${size}`,
          }))}><ShoppingBag size={17} /> Add to cart</button>
          {favoriteAction ?? <button className="button secondary" type="button" onClick={() => setNotice('Favorites preview only. Your saved products were not changed.')}><Heart size={17} /> Save to favorites</button>}
        </div>
        {notice && <p className="detail-notice" role="status">{notice} {notice === 'Added to your cart.' && <Link href="/cart">View cart</Link>}</p>}
        <fieldset className="product-addons"><legend><Camera size={18} /> Add-on services</legend>{services.slice(0, 3).map((service) => <label key={service.id}><input type="checkbox" name={service.id} /><span>{service.name}</span><strong>{money(service.price)}</strong></label>)}</fieldset>
        <div className="mini-shipping"><Truck size={20} /><div><strong>International shipping</strong><p>Estimated after the warehouse measures your parcel.</p></div><Link href="/shipping-estimator" className="text-link">Estimate shipping</Link></div>
      </div>
    </div>
    <section className="product-information" aria-label="Product information">
      <div className="page-tabs" role="tablist" aria-label="Product information tabs">{tabs.map((name, index) => <button type="button" role="tab" id={`product-tab-${name}`} aria-controls={`product-panel-${name}`} key={name} aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)} onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        setTab(next);
        document.getElementById(`product-tab-${next}`)?.focus();
      }}>{name}</button>)}</div>
      {tabs.map((name) => <div key={name} className="product-tab-body" id={`product-panel-${name}`} role="tabpanel" tabIndex={0} aria-labelledby={`product-tab-${name}`} hidden={tab !== name}>
        {name === 'Description' && <p>{item.name} is a {item.category.toLowerCase()} listing sourced from {item.source}. Check the selected variant and availability before comparing warehouse and shipping options.</p>}
        {name === 'Specs' && <dl className="spec-list"><dt>Product ID</dt><dd><code>{shareCode}</code></dd><dt>Source</dt><dd>{item.source}</dd><dt>Category</dt><dd>{item.category}</dd><dt>Selected variant</dt><dd>{item.option?.label ?? `${color} · ${size}`}</dd></dl>}
        {name === 'Policies' && <p>International shipping is estimated separately. Inspection is a visual check, and return eligibility depends on the marketplace and the shipment stage. <Link href="/help">Read ShopCompass policies</Link>.</p>}
      </div>)}
    </section>
  </>;
}

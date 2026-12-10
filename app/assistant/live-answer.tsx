import Link from 'next/link';
import { money, photo, type Stock } from '../../lib/catalog';
import { StockChip } from '../product-card';
import { AnswerMarkdown } from './answer-markdown';

type Product = { id: string; name: string; price: number; stock: Stock; image: number };

export type LiveMessage = { role: 'customer' | 'assistant'; text: string; products?: Product[]; href?: string };

export function LiveAnswer({ message, onNavigate }: { message: LiveMessage; onNavigate?: () => void }) {
  const { role, text, products, href } = message;
  if (role === 'customer') return <div className="user-message"><p>{text}</p></div>;

  return <div className="assistant-bubble">
    {text && <AnswerMarkdown text={text} />}
    {href && /^\/orders\/SCP?-\d{6}-(?:\d{4}|[A-F0-9]{16})$/.test(href) && <Link href={href} onClick={onNavigate}>View details</Link>}
    {Boolean(products?.length) && <ul className="assistant-product-list" aria-label="Products">
      {products?.map((product) => <li key={product.id}>
        <Link href={'/products/' + product.id} className="assistant-product-link" onClick={onNavigate}>
          <img src={photo(product.image)} alt="" width={48} height={48} />
          <div>
            <strong>{product.name}</strong>
            <span className="assistant-product-meta"><span>{money(product.price)}</span><StockChip stock={product.stock} /></span>
          </div>
        </Link>
      </li>)}
    </ul>}
  </div>;
}

export function TypingDots() {
  return <div className="assistant-bubble" role="status">
    <span className="sr-only">Assistant is typing</span>
    <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
  </div>;
}

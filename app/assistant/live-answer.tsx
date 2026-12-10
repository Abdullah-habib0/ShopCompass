import Link from 'next/link';
import { money, photo, type Stock } from '../../lib/catalog';
import type { OrderStage } from '../../lib/orders';
import { OrderStatus } from '../order-ui';
import { StockChip } from '../product-card';
import { AnswerMarkdown } from './answer-markdown';

type Product = { id: string; name: string; price: number; stock: Stock; image: number };
type Order = {
  reference: string; ordered_on: string; status: OrderStage; warehouse: string | null; href: string;
  items: { name: string | null; quantity: number }[]; additional_product_count: number;
};

export type LiveMessage = {
  role: 'customer' | 'assistant'; text: string; products?: Product[]; orders?: Order[]; href?: string;
};

const orderHref = /^\/orders\/SCP?-\d{6}-(?:\d{4}|[A-F0-9]{16})$/;

/** Orders are named by what was bought; the reference only lives in the link. */
function orderTitle({ items, additional_product_count: more }: Order) {
  const names = items.map(({ name, quantity }) => (name ?? 'Item name unavailable') + (quantity > 1 ? ` × ${quantity}` : ''));
  return names.join(', ') + (more > 0 ? ` and ${more} more` : '');
}

function orderedOn(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? date
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(parsed);
}

export function LiveAnswer({ message, onNavigate }: { message: LiveMessage; onNavigate?: () => void }) {
  const { role, text, products, orders, href } = message;
  if (role === 'customer') return <div className="user-message"><p>{text}</p></div>;

  return <div className="assistant-bubble">
    {text && <AnswerMarkdown text={text} />}
    {href && orderHref.test(href) && <Link href={href} onClick={onNavigate}>View details</Link>}
    {Boolean(orders?.length) && <ul className="assistant-order-list" aria-label="Orders">
      {orders?.filter((order) => orderHref.test(order.href)).map((order) => <li key={order.reference}>
        <Link href={order.href} className="assistant-order-link" onClick={onNavigate}>
          <strong>{orderTitle(order)}</strong>
          <span className="assistant-order-meta">
            <OrderStatus status={order.status} />
            <span>Ordered {orderedOn(order.ordered_on)}</span>
            {order.warehouse && <span>{order.warehouse}</span>}
          </span>
        </Link>
      </li>)}
    </ul>}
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

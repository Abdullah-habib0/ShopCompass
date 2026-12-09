import Link from 'next/link';
import type { getParcel } from '../../../backend/fulfillment/service';
import { ParcelProgressForm } from '../fulfillment-forms';
import { OrderStatus, TrackingTimeline } from '../../order-ui';

export function ParcelDetail({ parcel }: { parcel: NonNullable<Awaited<ReturnType<typeof getParcel>>> }) {
  const { stage } = parcel;
  return <>
    <div className="page-intro order-heading"><div><h1>Parcel <code>{parcel.reference}</code></h1><p>{parcel.destination} · {parcel.weight.toFixed(2)} kg</p></div><OrderStatus status={stage.status} /></div>
    <div className="tracking-layout">
      <div className="tracking-main">
        <section className="content-card tracking-events"><h2>Parcel tracking</h2><TrackingTimeline events={parcel.events} />
          {stage.next && <ParcelProgressForm key={stage.status} reference={parcel.reference} status={stage.status} label={stage.next} />}
        </section>
      </div>
      <aside className="tracking-side"><section className="content-card"><h2>Orders in this parcel</h2>
        <ul className="fulfillment-list">{parcel.orders.map((reference) => <li key={reference}><Link className="text-link" href={`/orders/${reference}`}>{reference}</Link></li>)}</ul>
        <Link className="button secondary" href="/orders?view=parcels">My parcels</Link>
      </section></aside>
    </div>
  </>;
}

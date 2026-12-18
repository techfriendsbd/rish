import Link from "next/link";
import { getPreferences } from "@rish/core/server-preferences";
import { currentCartOwner } from "@rish/core/cart";
import { buyerUpdates } from "@rish/core/fulfillment";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { formatDate } from "@rish/core/i18n";

export default async function Page() {
  const [{ locale }, owner] = await Promise.all([getPreferences(), currentCartOwner()]);
  const c = fulfillmentCopy[locale];
  const updates = owner ? await buyerUpdates(owner) : [];
  return <section className="store-page fulfillment-page"><h1>{c.notifications}</h1>
    {updates.length ? <ul className="fulfillment-list">{updates.map(event => <li key={event.eventId}><div>
      <Link href={"/checkout/orders/" + event.orderId}>{event.shopName} · {event.kind === "approve_refund" ? c.refundStates.approved : event.kind === "record_refund" ? c.refundStates.recorded : c.statuses[event.state]}</Link>
      <p className="fulfillment-muted">{formatDate(event.createdAt, locale, { dateStyle: "medium", timeStyle: "short" })}</p>
    </div></li>)}</ul> : <p className="store-state">{c.noUpdates}</p>}
    <Link href="/orders">{c.orders}</Link>
  </section>;
}

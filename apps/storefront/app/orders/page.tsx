import Link from "next/link";
import { currentCartOwner } from "@rish/core/cart";
import { buyerOrders } from "@rish/core/fulfillment";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { formatDate, formatTaka } from "@rish/core/i18n";
import { getPreferences } from "@rish/core/server-preferences";
import { RecoveryForm } from "./RecoveryForm";

export default async function Page() {
  const [{ locale }, owner] = await Promise.all([getPreferences(), currentCartOwner()]);
  const c = fulfillmentCopy[locale];
  const orders = owner ? await buyerOrders(owner) : [];
  return <section className="store-page fulfillment-page"><h1>{c.orders}</h1>
    {orders.length ? <ul className="fulfillment-list">{orders.map(order => <li key={order.id}><div>
      <Link href={"/checkout/orders/" + order.id}>{order.id}</Link>
      <p className="fulfillment-muted">{formatDate(order.createdAt, locale)} · {order.status === "placed" ? c.placed : order.status === "pending_payment" ? c.pendingPayment : c.expiredPayment}</p></div>
      <strong>{formatTaka(order.totalPoisha, locale)}</strong></li>)}</ul> : <p>{c.empty}</p>}
    <RecoveryForm locale={locale} />
  </section>;
}

import { redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows } from "@rish/core/backoffice/contracts";
import { staffOrders } from "@rish/core/fulfillment";
import { reviewQueue } from "@rish/core/vendor/review";
import { vendorCopy } from "@rish/core/vendor/copy";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { formatDate, formatTaka } from "@rish/core/i18n";
import { getPreferences } from "@rish/core/server-preferences";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";

export default async function Page({ searchParams }: PageProps<"/orders">) {
  const [{ locale }, principal, query] = await Promise.all([getPreferences(), getBackofficeSession(), searchParams]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "orders.read")) return <PermissionDenied locale={locale} />;
  const c = fulfillmentCopy[locale];
  const q = typeof query.q === "string" ? query.q.slice(0, 160) : "";
  const token = await staffToken();
  const [orders, applications] = await Promise.all([staffOrders(token, q), q && allows(principal, "vendor.application.read") ?
    reviewQueue(token, { query: q, order: "newest", page: 1 }) : null]);
  return <AccessFrame locale={locale} principal={principal} current="orders"><section className="fulfillment-page">
    <h1>{c.lookup}</h1>
    <form className="fulfillment-search" action="/backoffice/orders"><label>{c.searchLabel}<input name="q" defaultValue={q} maxLength={160} /></label><button className="fulfillment-button">{c.search}</button></form>
    {orders.length ? <ul className="fulfillment-list">{orders.map(order => <li key={order.id}><div>
      <a href={"/backoffice/orders/" + order.id}>{order.id}</a><p>{order.address.name} · {order.address.email}</p>
      <p className="fulfillment-muted">{formatDate(order.createdAt, locale)} · {order.status === "placed" ? c.placed : order.status === "pending_payment" ? c.pendingPayment : c.expiredPayment}</p>
    </div><strong>{formatTaka(order.totalPoisha, locale)}</strong></li>)}</ul> : <p>{c.noResults}</p>}
    {applications && applications.rows.length > 0 && <section><h2>{vendorCopy[locale].queue}</h2><ul className="fulfillment-list">{applications.rows.map(application => <li key={application.id}><div>
      <a href={"/backoffice/applications/" + application.id}>{application.businessName || application.email}</a><p>{application.email}</p>
    </div></li>)}</ul></section>}
  </section></AccessFrame>;
}

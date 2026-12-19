import { notFound, redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows, StaffError } from "@rish/core/backoffice/contracts";
import { staffOrder } from "@rish/core/fulfillment";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { ParcelPanel, SupportCases } from "@rish/core/fulfillment/ui";
import { formatNumber, formatTaka } from "@rish/core/i18n";
import { cartCopy } from "@rish/core/cart/copy";
import type { QuoteInput } from "@rish/core/cart/contracts";
import { getPreferences } from "@rish/core/server-preferences";
import { uuidSchema } from "@rish/core/vendor/http";
import { AccessFrame, PermissionDenied } from "../../components/AccessFrame";

export default async function Page({ params }: PageProps<"/orders/[id]">) {
  const [{ locale }, principal, { id }] = await Promise.all([getPreferences(), getBackofficeSession(), params]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "orders.read")) return <PermissionDenied locale={locale} />;
  if (!uuidSchema.safeParse(id).success) notFound();
  const data = await staffOrder(await staffToken(), id).catch(error => { if (error instanceof StaffError && error.code === "missing") notFound(); throw error; });
  const c = fulfillmentCopy[locale];
  const support = allows(principal, "orders.support");
  const finance = allows(principal, "finance.manage");
  const { order } = data;
  return <AccessFrame locale={locale} principal={principal} current="orders"><section className="fulfillment-page">
    <a href="/backoffice/orders">{c.lookup}</a>
    <h1>{c.orderId}</h1><p className="fulfillment-id">{order.id}</p>
    <p>{c.customer} · {order.address.name} · {order.address.email}</p>
    <p>{c.payment} · {cartCopy[locale].payments[order.paymentMethod as QuoteInput["payment"]]} · {formatTaka(order.totalPoisha, locale)}</p>
    <a href="#support-cases" className="fulfillment-jump">{c.support} ({formatNumber(data.cases.length, locale)})</a>
    <h2>{c.parcels}</h2>{data.parcels.map(detail => <ParcelPanel key={detail.parcel.id} detail={detail} locale={locale} role="staff" support={support} cod={order.paymentMethod === "cod"}
      finance={finance} endpoint={"/backoffice/api/orders/parcels/" + detail.parcel.id} />)}
    <SupportCases data={data} locale={locale} editable={support} />
  </section></AccessFrame>;
}

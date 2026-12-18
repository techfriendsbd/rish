import Link from "next/link";
import { notFound } from "next/navigation";
import { currentCartOwner } from "@rish/core/cart";
import { readOrder } from "@rish/core/checkout";
import { buyNowHref } from "@rish/core/storefront/detail-contracts";
import { districtId } from "@rish/core/checkout/geography";
import { placementSchema } from "@rish/core/checkout/contracts";
import { checkoutCopy } from "@rish/core/checkout/copy";
import { cartCopy, cartLabels } from "@rish/core/cart/copy";
import { getPreferences } from "@rish/core/server-preferences";
import { formatDate } from "@rish/core/i18n";
import type { QuoteInput } from "@rish/core/cart/contracts";
import { Amounts, dateRange } from "../../Summary";
import "../../checkout.css";

export default async function Receipt({ params }: PageProps<"/checkout/orders/[id]">) {
  const [{ id }, { locale }, owner] = await Promise.all([params, getPreferences(), currentCartOwner()]);
  if (!owner || !placementSchema.safeParse({ quoteId: id }).success) notFound();
  const result = await readOrder(owner, id);
  if (!result) notFound();
  const { order, parcels } = result;
  const c = checkoutCopy[locale], cart = cartCopy[locale], l = cartLabels(locale);
  const line = parcels[0]?.lines[0];
  const checkoutHref = order.source === "buy-now" && line ? buyNowHref({
    offerId: line.offerId, productId: line.productId, variantId: line.variantId, quantity: line.quantity,
    expectedPricePoisha: line.pricePoisha, area: districtId(order.address.district)
  }) : "/checkout";
  const title = order.status === "placed" ? c.placed : order.status === "payment_expired" ? c.paymentExpired : c.pending;
  return <section className="store-page checkout-receipt">
    <h1>{title}</h1>
    <div className="checkout-panel is-current">
      <p>{order.status === "placed" ? c.codBody : order.status === "payment_expired" ? c.expiredBody : c.pendingBody}</p>
      <dl className="cart-breakdown checkout-receipt-id">
        <div><dt>{c.orderNumber}</dt><dd>{id}</dd></div>
        <div><dt>{c.method}</dt><dd>{cart.payments[order.paymentMethod as QuoteInput["payment"]]}</dd></div>
        {order.status === "pending_payment" && order.holdExpiresAt && <div><dt>{c.heldUntil}</dt>
          <dd>{formatDate(order.holdExpiresAt, locale, { dateStyle: "medium", timeStyle: "short" })}</dd></div>}
      </dl>
      <Amounts amounts={order.amounts} locale={locale} />
    </div>
    <div className="checkout-panel is-current">
      <h2>{c.delivery}</h2>
      {parcels.map(parcel => <section key={parcel.id} className="checkout-parcel">
        <h3>{parcel.shopName}</h3>
        <p>{c.estimate} · {dateRange(parcel.deliveryDates, locale)}</p>
        <ul>{parcel.lines.map(line => <li key={line.offerId} className="checkout-line">
          <div><strong>{line.name}</strong><p className="cart-muted">{line.variant} · {cart.quantity} {l.number(line.quantity)}</p></div>
          <span>{l.taka(line.pricePoisha * line.quantity)}</span></li>)}</ul>
        <Amounts amounts={parcel.amounts} locale={locale} totalLabel={order.paymentMethod === "cod" ? c.due : c.total} />
      </section>)}
    </div>
    <div className="checkout-actions">{order.status !== "placed" && <Link className="cart-button" href={checkoutHref}>{c.retryCheckout}</Link>}
      <Link className="cart-button cart-primary" href="/catalog">{c.continueShopping}</Link>
      {"guest" in owner && order.status === "placed" && <Link className="cart-button" href="/sign-in">{c.createAccount}</Link>}</div>
  </section>;
}

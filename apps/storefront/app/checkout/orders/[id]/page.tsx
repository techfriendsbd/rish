import Link from "next/link";
import { notFound } from "next/navigation";
import { currentCartOwner } from "@rish/core/cart";
import { buyerParcels } from "@rish/core/fulfillment";
import { ParcelPanel } from "@rish/core/fulfillment/ui";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { readOrder } from "@rish/core/checkout";
import { placementSchema } from "@rish/core/checkout/contracts";
import { checkoutCopy } from "@rish/core/checkout/copy";
import { cartCopy, cartLabels } from "@rish/core/cart/copy";
import { getPreferences } from "@rish/core/server-preferences";
import { formatDate } from "@rish/core/i18n";
import type { QuoteInput } from "@rish/core/cart/contracts";
import { Amounts, dateRange } from "../../Summary";
import { paymentGatewayAvailable } from "@rish/core/payments/sslcommerz";
import { PaymentActions } from "../../PaymentActions";
import "../../checkout.css";

export default async function Receipt({ params }: PageProps<"/checkout/orders/[id]">) {
  const [{ id }, { locale }, owner] = await Promise.all([params, getPreferences(), currentCartOwner()]);
  if (!owner || !placementSchema.safeParse({ quoteId: id }).success) notFound();
  const result = await readOrder(owner, id);
  if (!result) notFound();
  const { order, attempts, needsReview } = result;
  const details = await buyerParcels(owner, id);
  const c = checkoutCopy[locale], cart = cartCopy[locale], l = cartLabels(locale), f = fulfillmentCopy[locale];
  const progressed = order.status === "placed" && details.some(({ parcel }) => parcel.fulfillmentState !== "awaiting_confirmation");
  const attempt = attempts[0];
  const paid = attempt?.status === "paid";
  const pending = order.status === "pending_payment";
  const retry = order.status === "payment_expired" && !needsReview;
  const title = progressed ? f.orderDetails : paid ? c.paymentSuccess : order.status === "placed" ? c.placed : needsReview ? c.paymentReview :
    attempt?.status === "failed" ? c.paymentFailed : attempt?.status === "cancelled" ? c.paymentCancelled : pending ? c.pending : c.paymentExpired;
  const body = paid ? c.paidBody : order.status === "placed" ? c.codBody : needsReview ? c.reviewBody :
    attempt?.status === "failed" ? c.failedBody : attempt?.status === "cancelled" ? c.cancelledBody : pending ? c.pendingBody : c.expiredBody;
  return <section className="store-page checkout-receipt">
    <Link href="/orders">{fulfillmentCopy[locale].orders}</Link>
    <h1>{title}</h1>
    <div className="checkout-panel is-current">
      {!progressed && <p>{body}</p>}
      <dl className="cart-breakdown checkout-receipt-id">
        <div><dt>{c.orderNumber}</dt><dd>{id}</dd></div>
        <div><dt>{c.method}</dt><dd>{cart.payments[order.paymentMethod as QuoteInput["payment"]]}{attempt && <small className="payment-provider">SSLCommerz Sandbox</small>}</dd></div>
        {order.status === "pending_payment" && order.holdExpiresAt && <div><dt>{c.heldUntil}</dt>
          <dd>{formatDate(order.holdExpiresAt, locale, { dateStyle: "medium", timeStyle: "short" })}</dd></div>}
      </dl>
      <Amounts amounts={order.amounts} locale={locale} totalLabel={progressed ? f.checkoutTotal : undefined} />
      {(pending || needsReview && !paid) && <PaymentActions orderId={id} locale={locale} available={paymentGatewayAvailable()} allowResume={pending && !needsReview} />}
      {retry && <div className="checkout-actions payment-actions"><Link className="cart-button cart-primary" href={`/checkout?retry=${id}`}>{c.retryCheckout}</Link></div>}
    </div>
    <div className="checkout-panel is-current">
      <h2>{c.delivery}</h2>
      {details.map(detail => { const { parcel } = detail; return <ParcelPanel detail={detail} locale={locale} role="buyer" endpoint={"/api/orders/parcels/" + parcel.id} key={parcel.id}>
        {["awaiting_confirmation", "confirmed", "packed", "shipped"].includes(parcel.fulfillmentState) && <p>{c.estimate} · {dateRange(parcel.deliveryDates, locale)}</p>}
        <ul>{parcel.lines.map(line => <li key={line.offerId} className="checkout-line">
          <div><strong>{line.name}</strong><p className="cart-muted">{line.variant} · {cart.quantity} {l.number(line.quantity)}</p></div>
          <span>{l.taka(line.pricePoisha * line.quantity)}</span></li>)}</ul>
        <Amounts amounts={parcel.amounts} locale={locale} totalLabel={order.paymentMethod === "cod" && ["awaiting_confirmation", "confirmed", "packed", "shipped"].includes(parcel.fulfillmentState) ? c.due : progressed ? f.parcelTotal : c.total} />
      </ParcelPanel>; })}
    </div>
    <div className="checkout-actions">
      <Link className={order.status === "placed" ? "cart-button cart-primary" : "cart-button"} href="/catalog">{c.continueShopping}</Link>
      {"guest" in owner && order.status === "placed" && <Link className="cart-button" href="/sign-in">{c.createAccount}</Link>}</div>
  </section>;
}

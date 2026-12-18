import Link from "next/link";
import { getPreferences } from "@rish/core/server-preferences";
import { getAppSession } from "@rish/core/auth";
import { currentCartOwner } from "@rish/core/cart";
import { buyNowIntentSchema } from "@rish/core/storefront/detail-contracts";
import { checkoutPreview, readOrder, issueCheckoutQuote } from "@rish/core/checkout";
import { checkoutRequestSchema, placementSchema, type CheckoutSource } from "@rish/core/checkout/contracts";
import { checkoutCopy } from "@rish/core/checkout/copy";
import { detailCopy } from "../components/detail-copy";
import { CheckoutForm, type Draft } from "./CheckoutForm";
import { districtId } from "@rish/core/checkout/geography";
import { paymentGatewayAvailable } from "@rish/core/payments/sslcommerz";
import "./checkout.css";

export default async function Checkout({ searchParams }: PageProps<"/checkout">) {
  const [{ locale }, raw, owner, session] = await Promise.all([getPreferences(), searchParams, currentCartOwner(), getAppSession("customer")]);
  const c = checkoutCopy[locale];
  const { intent, retry, ...fields } = raw;
  const parsed = buyNowIntentSchema.safeParse(fields);
  let source: CheckoutSource | null = intent === "buy-now" && parsed.success ? { intent, selection: parsed.data } :
    intent === undefined ? { intent: "cart" } : null;
  let retryDraft: Draft | undefined;
  let retryId: string | undefined;
  if (owner && typeof retry === "string" && placementSchema.safeParse({ quoteId: retry }).success) {
    const prior = await readOrder(owner, retry);
    if (prior?.order.status === "payment_expired") {
      const { order, parcels } = prior;
      const line = parcels[0]?.lines[0];
      source = order.source === "buy-now" && line ? { intent: "buy-now", selection: {
        offerId: line.offerId, productId: line.productId, variantId: line.variantId, quantity: line.quantity,
        expectedPricePoisha: line.pricePoisha, area: districtId(order.address.district)
      } } : { intent: "cart" };
      const request = checkoutRequestSchema.safeParse({ source, address: order.address, speed: order.speed, payment: order.paymentMethod });
      if (request.success) {
        const quote = await issueCheckoutQuote(owner, request.data);
        retryDraft = { address: order.address, speed: order.speed, payment: request.data.payment, step: "payment", quote };
        retryId = retry;
      }
    }
  }
  const back = source?.intent === "buy-now" ?
    `/catalog/${source.selection.productId}?offer=${source.selection.offerId}&variant=${source.selection.variantId}` : "/cart";
  return <section className="store-page checkout-page">
    <header className="checkout-heading"><h1>{c.title}</h1>
      <Link className="store-text-link" href={back}>{source?.intent === "buy-now" ? detailCopy[locale].back : c.backCart}</Link>
    </header>
    {source ? <CheckoutForm key={JSON.stringify([session?.accountId, source])} source={source} preview={await checkoutPreview(owner, source)} locale={locale}
      accountKey={session?.accountId ?? "guest"} email={session?.email ?? ""} back={back} gatewayAvailable={paymentGatewayAvailable()} retryDraft={retryDraft} retryId={retryId} /> :
      <p role="alert">{c.invalidSelection}</p>}
  </section>;
}

import Link from "next/link";
import { getPreferences } from "@rish/core/server-preferences";
import { getAppSession } from "@rish/core/auth";
import { currentCartOwner } from "@rish/core/cart";
import { buyNowIntentSchema } from "@rish/core/storefront/detail-contracts";
import { checkoutPreview } from "@rish/core/checkout";
import type { CheckoutSource } from "@rish/core/checkout/contracts";
import { checkoutCopy } from "@rish/core/checkout/copy";
import { detailCopy } from "../components/detail-copy";
import { CheckoutForm } from "./CheckoutForm";
import "./checkout.css";

export default async function Checkout({ searchParams }: PageProps<"/checkout">) {
  const [{ locale }, raw, owner, session] = await Promise.all([getPreferences(), searchParams, currentCartOwner(), getAppSession("customer")]);
  const c = checkoutCopy[locale];
  const { intent, ...fields } = raw;
  const parsed = buyNowIntentSchema.safeParse(fields);
  const source: CheckoutSource | null = intent === "buy-now" && parsed.success ? { intent, selection: parsed.data } :
    intent === undefined ? { intent: "cart" } : null;
  const back = source?.intent === "buy-now" ?
    `/catalog/${source.selection.productId}?offer=${source.selection.offerId}&variant=${source.selection.variantId}` : "/cart";
  return <section className="store-page checkout-page">
    <header className="checkout-heading"><h1>{c.title}</h1>
      <Link className="store-text-link" href={back}>{source?.intent === "buy-now" ? detailCopy[locale].back : c.backCart}</Link>
    </header>
    {source ? <CheckoutForm key={JSON.stringify([session?.accountId, source])} source={source} preview={await checkoutPreview(owner, source)} locale={locale}
      accountKey={session?.accountId ?? "guest"} email={session?.email ?? ""} back={back} /> :
      <p role="alert">{c.invalidSelection}</p>}
  </section>;
}

import Link from "next/link";
import { getPreferences } from "@rish/core/server-preferences";
import { buyNowIntentSchema } from "@rish/core/storefront/detail-contracts";
import { resolveBuyNow } from "@rish/core/storefront/detail";
import { formatTaka } from "@rish/core/i18n";
import { detailCopy } from "../components/detail-copy";
import { cartCopy } from "@rish/core/cart/copy";

export default async function Checkout({ searchParams }: PageProps<"/checkout">) {
  const [{ locale }, raw] = await Promise.all([getPreferences(), searchParams]);
  const c = detailCopy[locale], cart = cartCopy[locale];
  const { intent, ...fields } = raw;
  const parsed = buyNowIntentSchema.safeParse(fields);
  const result = intent === "buy-now" && parsed.success ? await resolveBuyNow(parsed.data) : null;
  const row = result?.row;
  const back = row ? `/catalog/${row.product.id}?offer=${row.offer.id}&variant=${row.variant.id}` : "/catalog";
  return <section className="store-page">
    <h1>{c.checkout}</h1>
    {result && "quote" in result && result.quote && row ? <>
      <p>{c.checkoutPending}</p>
      <div className="detail-checkout-summary">
        <h2>{row.product.name}</h2><p>{row.variant.name} · {row.shop.name}</p>
        <dl><div><dt>{c.subtotal}</dt><dd>{formatTaka(result.quote.subtotalPoisha, locale)}</dd></div>
          {result.quote.standardFeePoisha !== null && <div><dt>{cart.standardFee}</dt><dd>{formatTaka(result.quote.standardFeePoisha, locale)}</dd></div>}
          {result.quote.promotionPoisha > 0 && <div><dt>{cart.promo}</dt><dd>−{formatTaka(result.quote.promotionPoisha, locale)}</dd></div>}
          {result.quote.totalPoisha !== null && <div><dt>{c.orderEstimate}</dt><dd>{formatTaka(result.quote.totalPoisha, locale)}</dd></div>}
        </dl>
        {result.quote.totalPoisha === null && <p>{c.noDelivery}</p>}
      </div>
    </> : <p role="alert">{result && "error" in result && result.error ? cart.errors[result.error] : c.unavailableSelection}</p>}
    <p>{c.cartIntact}</p><Link className="store-text-link" href={back}>{row ? c.back : c.browse}</Link>
  </section>;
}

import { cartCopy, cartLabels } from "@rish/core/cart/copy";
import { checkoutCopy } from "@rish/core/checkout/copy";
import type { CheckoutView } from "@rish/core/checkout";
import { formatDate, type Locale } from "@rish/core/i18n";
import type { DeliveryDates, ParcelAmounts } from "@rish/db/order-schema";

export function dateRange(dates: DeliveryDates, locale: Locale) {
  const label = (date: string) => formatDate(new Date(date + "T12:00:00Z"), locale, { day: "numeric", month: "short" });
  return dates[0] === dates[1] ? label(dates[0]) : label(dates[0]) + " – " + label(dates[1]);
}

export function Amounts({ amounts, locale, totalLabel }: { amounts: ParcelAmounts; locale: Locale; totalLabel?: string }) {
  const c = cartCopy[locale], l = cartLabels(locale);
  const rows = [
    [c.subtotal, amounts.subtotalPoisha], [c.standardFee, amounts.standardFeePoisha],
    [c.expressFee, amounts.expressPoisha || null], [c.codFee, amounts.codPoisha || null],
    [c.shopVoucher, -amounts.shopDiscountPoisha || null], [c.platformVoucher, -amounts.platformDiscountPoisha || null],
    [c.promo, -amounts.promotionPoisha || null]
  ] as const;
  return <dl className="cart-breakdown" aria-live="polite">
    {rows.map(([label, amount]) => amount !== null && <div key={label}><dt>{label}</dt><dd>{l.taka(amount)}</dd></div>)}
    {amounts.totalPoisha !== null && <div className="cart-total"><dt>{totalLabel ?? checkoutCopy[locale].total}</dt><dd>{l.taka(amounts.totalPoisha)}</dd></div>}
  </dl>;
}

export function CheckoutSummary({ view, locale, quoted, buyNow, children }: { view: CheckoutView; locale: Locale; quoted: boolean; buyNow: boolean; children?: React.ReactNode }) {
  const c = checkoutCopy[locale], cart = cartCopy[locale], l = cartLabels(locale);
  const groups = [...new Set(view.lines.map(line => line.shopId))];
  return <aside className="checkout-summary detail-checkout-summary" aria-labelledby="checkout-summary-heading">
    <h2 id="checkout-summary-heading">{c.orderSummary}</h2>
    {groups.map(shopId => {
      const lines = view.lines.filter(line => line.shopId === shopId);
      const parcel = view.parcels.find(row => row.shopId === shopId);
      return <section key={shopId} className="checkout-parcel">
        <h3>{lines[0].shopName}</h3>
        {quoted && <p className="cart-muted">{parcel?.dates ? `${c.estimate} · ${dateRange(parcel.dates, locale)}` : cart.parcelUnavailable}</p>}
        <ul>{lines.map(line => <li key={line.offerId}>
          <div className="checkout-line"><div><strong>{line.name}</strong><p className="cart-muted">{line.variant} · {cart.quantity} {l.number(line.quantity)}</p></div>
            <span>{l.taka(line.pricePoisha * line.quantity)}</span></div>
          {!line.available ? <p className="cart-error">{cart.unavailable}</p> : line.stock < line.quantity ?
            <p className="cart-error">{l.onlyStock(line.stock)}</p> : null}
          {line.pricePoisha !== line.priorPricePoisha && <p className="cart-error">{l.priceChange(line.priorPricePoisha, line.pricePoisha)}</p>}
        </li>)}</ul>
        {quoted && parcel?.totalPoisha !== null && parcel?.totalPoisha !== undefined &&
          <p className="checkout-parcel-total">{c.total} <strong>{l.taka(parcel.totalPoisha)}</strong></p>}
      </section>;
    })}
    {view.pricing.voucherResults.map(({ code, reason }) => <p key={code}>{code}{reason && <span className="cart-error"> · {cart.errors[reason]}</span>}</p>)}
    <Amounts amounts={view.pricing} locale={locale} totalLabel={quoted ? c.total : cart.total} />
    {!quoted && <p className="cart-muted">{c.estimatePending}</p>}
    {buyNow && <p className="cart-muted">{c.cartIntact}</p>}
    {children}
  </aside>;
}

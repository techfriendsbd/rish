import Link from "next/link";
import { checkoutCopy } from "@rish/core/checkout/copy";
import { currentCartOwner } from "@rish/core/cart";
import { getCart, type CartView } from "@rish/core/cart/service";
import { cartCopy, cartLabels } from "@rish/core/cart/copy";
import { maxCartQuantity } from "@rish/core/cart/contracts";
import { getPricingSettings } from "@rish/core/cart/settings";
import { getPreferences } from "@rish/core/server-preferences";
import { formatNumber, type Locale } from "@rish/core/i18n";
import { CartForm } from "./CartForm";

function ShopGroup({ group, locale }: { group: CartView["groups"][number]; locale: Locale }) {
  const c = cartCopy[locale];
  const l = cartLabels(locale);
  const { pricing } = group;
  const threshold = getPricingSettings().freeStandardFromPoisha;
  const remaining = pricing?.freeStandardRemainingPoisha ?? 0;
  const deliveryFee = pricing?.standardFeePoisha === null || !pricing?.estimatedBusinessDays ? null :
    pricing.standardFeePoisha + pricing.expressPoisha;
  return (
    <section aria-labelledby={group.shopId} className="cart-shop">
      <header className="cart-shop-header">
        <h2 id={group.shopId}>{group.shopName}</h2>
        {pricing && <div className="cart-delivery">
          {deliveryFee === null || !pricing.estimatedBusinessDays ? <p>{c.parcelUnavailable}</p> :
            <p>{l.days(pricing.estimatedBusinessDays)} · {deliveryFee ? l.taka(deliveryFee) : c.free}</p>}
          {pricing.standardDays && (remaining > 0 || deliveryFee !== 0) && <div className="cart-progress">
            <p id={`delivery-${group.shopId}`}>{remaining ? l.remaining(remaining) : l.qualifies}</p>
            {remaining > 0 && <progress aria-labelledby={`delivery-${group.shopId}`} value={threshold - remaining} max={threshold} />}
          </div>}
        </div>}
      </header>
      <ul className="cart-items">{group.items.map(item => {
        const title = `${item.name} · ${item.variant}`;
        return <li key={item.offerId} className="cart-item">
          <div className="cart-item-heading">
            <div>
              <h3>{item.unavailable ? item.name : <Link href={`/catalog/${item.productId}`}>{item.name}</Link>}</h3>
              <p className="cart-muted">{item.variant}</p>
            </div>
            {!item.unavailable && <strong className="cart-amount">{l.taka(item.billableQuantity * item.unitPoisha)}</strong>}
          </div>
          {item.billableQuantity > 1 && <p className="cart-muted">{l.taka(item.unitPoisha)} × {l.number(item.billableQuantity)}</p>}
          {item.unavailable && <p className="cart-error">{item.outOfStock ? c.outOfStock : c.unavailable} · {c.quantity} {l.number(item.quantity)}</p>}
          {!item.unavailable && item.quantity > item.stock && <p className="cart-error">{l.onlyStock(item.stock)} · {c.quantity} {l.number(item.quantity)}</p>}
          {item.priceChanged && <p className="cart-error">{l.priceChange(item.pricePoisha, item.unitPoisha)}</p>}
          <div className="cart-controls">
            {!item.unavailable && <CartForm locale={locale} label={c.update} actionLabel={`${c.update} · ${title}`}
              intent={{ action: "set", offerId: item.offerId }} key={item.stock}>
              <label>{c.quantity}<input name="quantity" type="text" inputMode="numeric" pattern="[0-9০-৯]+" maxLength={5}
                defaultValue={formatNumber(Math.min(maxCartQuantity, item.quantity, item.stock), locale, { useGrouping: false })} required /></label>
            </CartForm>}
            <CartForm locale={locale} label={c.remove} actionLabel={`${c.remove} · ${title}`} intent={{ action: "remove", offerId: item.offerId }} />
          </div>
          {item.priceChanged && <CartForm locale={locale} label={c.accept} intent={{ action: "acceptPrice", offerId: item.offerId, pricePoisha: item.unitPoisha }} />}
        </li>;
      })}</ul>
    </section>
  );
}

function MergeNotice({ cart, locale }: { cart: CartView; locale: Locale }) {
  const c = cartCopy[locale];
  const l = cartLabels(locale);
  if (!cart.mergeNotice.length) return null;
  return <section className="cart-merge" aria-labelledby="merge-heading">
    <h2 id="merge-heading">{c.merge}</h2>
    <ul>{cart.mergeNotice.map(line => <li key={line.offerId}>
      <strong>{line.name} · {line.variant}</strong>
      <p>{line.shopName} · {line.unavailable ? c.mergeUnavailable : line.full ? c.mergeFull :
        line.added ? l.mergedQuantity(line.added) : line.capped ? l.onlyStock(line.available) : c.noAddition}
      {line.capped && line.added > 0 && ` · ${l.onlyStock(line.available)}`}</p>
    </li>)}</ul>
    <CartForm intent={{ action: "dismissMerge" }} locale={locale} label={c.dismiss} />
  </section>;
}

function Summary({ cart, locale }: { cart: CartView; locale: Locale }) {
  const c = cartCopy[locale];
  const l = cartLabels(locale);
  const settings = getPricingSettings();
  const q = cart.pricing;
  const { input } = q;
  const amounts = [
    { label: c.subtotal, amount: q.subtotalPoisha },
    { label: c.standardFee, amount: q.standardFeePoisha },
    { label: c.expressFee, amount: q.expressPoisha || null },
    { label: c.codFee, amount: q.codPoisha || null },
    { label: c.shopVoucher, amount: -q.shopDiscountPoisha || null },
    { label: c.platformVoucher, amount: -q.platformDiscountPoisha || null },
    { label: c.promo, amount: -q.promotionPoisha || null }
  ];
  const deliveryError = q.deliveryReason === "area" ? c.areaUnavailable : q.deliveryReason ?
    (input.speed === "express" ? c.expressUnavailable : c.standardUnavailable) : null;
  const paymentError = q.paymentReason === "orderLimit" ? c.codLimit :
    q.paymentReason === "disabled" ? c.paymentUnavailable : q.paymentReason ? c.codUnavailable : null;
  return (
    <aside className="cart-summary" aria-labelledby="order-estimate">
      <h2 id="order-estimate">{c.estimate}</h2>
      <CartForm locale={locale} intent={{ action: "options" }} label={c.quote} primary>
        <div className="cart-option"><label htmlFor="cart-area">{c.area}</label><select id="cart-area" name="area" defaultValue={input.area} required>
          {!Object.hasOwn(settings.areas, input.area) && <option value={input.area} disabled>{c.areaUnavailable}</option>}
          {Object.entries(settings.areas).map(([id, area]) => <option key={id} value={id}>{area.label[locale]}</option>)}
        </select></div>
        <div className="cart-option"><label htmlFor="cart-speed">{c.speed}</label><select id="cart-speed" name="speed" defaultValue={input.speed}>
          <option value="standard">{c.standard}</option><option value="express">{c.express}</option>
        </select></div>
        <div className="cart-option"><label htmlFor="cart-payment">{c.payment}</label><select id="cart-payment" name="payment" defaultValue={input.payment}>
          {[...new Set([...settings.enabledPayments, input.payment])].map(method => <option key={method} value={method}>{c.payments[method]}</option>)}
        </select></div>
      </CartForm>
      {(deliveryError || paymentError) && <div className="cart-error" role="alert">
        {deliveryError && <p>{deliveryError}</p>}{paymentError && <p>{paymentError}</p>}
      </div>}
      <div className="cart-vouchers">
        <CartForm locale={locale} intent={{ action: "applyVoucher" }} label={c.apply}>
          <label>{c.voucher}<input name="code" type="text" maxLength={32} autoCapitalize="characters" autoComplete="off" required /></label>
        </CartForm>
        {q.voucherResults.map(({ code, reason }) => <div className="cart-voucher" key={code}>
          <div><bdi>{code}</bdi>{reason && <p className="cart-error">{c.errors[reason]}</p>}</div>
          <CartForm locale={locale} label={c.remove} actionLabel={`${c.remove} · ${code}`} intent={{ action: "removeVoucher", code }} />
        </div>)}
      </div>
      <dl className="cart-breakdown" aria-live="polite">
        {amounts.map(({ label, amount }) => amount !== null && <div key={label}><dt>{label}</dt><dd>{l.taka(amount)}</dd></div>)}
        {q.totalPoisha !== null && <div className="cart-total"><dt>{c.total}</dt><dd>{l.taka(q.totalPoisha)}</dd></div>}
      </dl>
      {q.totalPoisha !== null && !cart.ready && <p className="cart-error">{c.checkoutWarning}</p>}
      <Link className="cart-button cart-primary cart-checkout-link" href="/checkout">{checkoutCopy[locale].title}</Link>
      <p className="cart-muted">{c.draft}</p>
    </aside>
  );
}

export default async function CartPage() {
  const [{ locale }, owner] = await Promise.all([getPreferences(), currentCartOwner()]);
  const cart = await getCart(owner);
  const c = cartCopy[locale];
  return <section className="cart-page">
    <header className="cart-page-header"><h1>{c.title}</h1><Link href="/catalog">{c.browse}</Link></header>
    <MergeNotice cart={cart} locale={locale} />
    {cart.groups.length === 0 ? <p>{c.empty}</p> : <div className="cart-layout">
      <div className="cart-groups">{cart.groups.map(group => <ShopGroup key={group.shopId} group={group} locale={locale} />)}</div>
      <Summary cart={cart} locale={locale} />
    </div>}
  </section>;
}

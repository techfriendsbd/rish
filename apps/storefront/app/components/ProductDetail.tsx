"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, Package, Truck, Star } from "lucide-react";
import Link from "next/link";
import { catalogCopy } from "@rish/core/catalog/copy";
import { cartCopy } from "@rish/core/cart/copy";
import { formatNumber, formatTaka, type Locale } from "@rish/core/i18n";
import { displaySpec } from "@rish/core/catalog/ui";
import { buyNowHref, effectiveSpecs } from "@rish/core/storefront/detail-presentation";
import type { DetailOffer, ProductDetailData } from "@rish/core/storefront/detail";
import { CartForm } from "../cart/CartForm";
import { ProductSpecifications } from "./ProductSpecifications";
import { detailCopy } from "./detail-copy";

function Gallery({ row, locale }: { row: DetailOffer; locale: Locale }) {
  const c = detailCopy[locale];
  const [index, setIndex] = useState(0);
  const photo = row.offer.photos[index];
  return <div className="detail-gallery">
    <div className={photo ? "detail-media" : "detail-media detail-media-empty"}>{photo ?
      <picture><source media="(max-width: 760px)" srcSet={`${photo.url}?w=320 320w, ${photo.url}?w=480 480w`} sizes="92vw" />
        {/* eslint-disable-next-line @next/next/no-img-element -- responsive approved upload endpoint */}
        <img src={`${photo.url}?w=640`} srcSet={[640, 960, 1280].map(width => `${photo.url}?w=${width} ${width}w`).join(", ")} sizes="560px" alt={row.product.name + " · " + row.variant.name} width={600} height={600} fetchPriority="high" loading="eager" /></picture> :
      <div className="detail-no-photo"><Package size={48} strokeWidth={1.25} aria-hidden /><span>{c.noPhoto}</span></div>}
    </div>
    {photo && <a className="detail-full-photo" href={photo.url} target="_blank" rel="noopener noreferrer">{locale === "en" ? "View full photo" : "সম্পূর্ণ ছবি দেখুন"}</a>}
    {row.offer.photos.length > 1 && <div className="detail-thumbnails">{row.offer.photos.map((candidate, i) =>
      <button type="button" key={candidate.id} aria-label={c.photo + " " + formatNumber(i + 1, locale)}
        aria-pressed={i === index} onClick={() => setIndex(i)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- approved upload endpoint */}
        <img src={`${candidate.url}?w=160`} alt="" width={64} height={64} loading="lazy" />
      </button>)}</div>}
  </div>;
}

function Verification({ row, locale }: { row: DetailOffer; locale: Locale }) {
  const c = catalogCopy[locale];
  if (!row.shop.verified && !row.shop.official) return null;
  return <span className="detail-verification"><BadgeCheck size={16} aria-hidden />
    {[row.shop.official ? c.official : "", row.shop.verified ? c.verified : ""].filter(Boolean).join(" · ")}</span>;
}

function Delivery({ row, locale }: { row: DetailOffer; locale: Locale }) {
  const c = detailCopy[locale], cart = cartCopy[locale];
  const d = row.delivery;
  const days = (range: number[]) => range[0] === range[1] ? formatNumber(range[0], locale) :
    range.map(n => formatNumber(n, locale)).join("–");
  const businessDays = (range: number[]) => range[0] === 1 && range[1] === 1 ? c.day : c.days;
  const fee = (amount: number) => amount === 0 ? cart.free : formatTaka(amount, locale);
  return <div className="detail-delivery-lines">
    {!d.standardDays || d.standardFeePoisha === null ? <p>{c.noDelivery}</p> : <>
      <p>{cart.standard} · {days(d.standardDays)} {businessDays(d.standardDays)} · <strong>{fee(d.standardFeePoisha)}</strong></p>
      {d.expressDays && d.expressFeePoisha !== null && <p>{cart.express} · {days(d.expressDays)} {businessDays(d.expressDays)} · <strong>{fee(d.expressFeePoisha)}</strong></p>}
      {d.cod && <p>{c.cod}</p>}
      {d.dispatchCutoff && <p>{c.cutoff} · {d.dispatchCutoff.split(":").map(part => formatNumber(Number(part), locale, { minimumIntegerDigits: 2, useGrouping: false })).join(":")}</p>}
    </>}
  </div>;
}

export function ProductDetail({ detail, locale }: { detail: ProductDetailData; locale: Locale }) {
  const c = detailCopy[locale], catalog = catalogCopy[locale], cart = cartCopy[locale];
  const router = useRouter();
  const params = useSearchParams();
  const variants = [...new Map(detail.offers.map(row => [row.variant.id, row.variant])).values()];
  const selected = detail.offers.find(row => row.offer.id === params.get("offer") &&
    (!params.get("variant") || row.variant.id === params.get("variant"))) ??
    detail.offers.find(row => row.variant.id === params.get("variant")) ?? detail.offers[0];
  const offers = detail.offers.filter(row => row.variant.id === selected.variant.id);
  const preferred = offers[0].offer.id;
  const number = (n: number) => formatNumber(n, locale);
  const taka = (n: number) => formatTaka(n, locale);
  const stock = (row: DetailOffer) => row.offer.available ? catalog.available + " · " + number(row.offer.quantity) : catalog.outOfStock;
  const areaLabel = detail.areas.find(area => area.id === detail.area)!;
  const choose = (row: DetailOffer) => {
    const next = new URLSearchParams(params.toString());
    next.set("offer", row.offer.id); next.set("variant", row.variant.id);
    window.history.replaceState(null, "", "?" + next);
  };
  const changeArea = (area: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("area", area);
    router.replace("?" + next, { scroll: false });
  };
  const warranty = effectiveSpecs(selected.category.template, selected.variant.brandSpecs, selected.offer.vendorSpecs)
    .filter(spec => /(^|_)warranty($|_)/.test(spec.field.key));
  const buyHref = buyNowHref({ productId: detail.product.id, variantId: selected.variant.id, offerId: selected.offer.id,
    quantity: 1, expectedPricePoisha: selected.offer.pricePoisha, area: detail.area });
  return <article className="detail-page">
    <nav aria-label={catalog.catalog} className="detail-crumb"><Link href="/catalog">{catalog.catalog}</Link> <span aria-hidden="true">/</span> {detail.category.name[locale]}</nav>
    <div className="detail-top">
      <header className="detail-heading">
        <h1>{detail.product.name}</h1>
        {detail.brand && <p className="detail-muted">{detail.brand}</p>}
        {detail.rating !== null && <p className="detail-verification"><Star size={17} aria-hidden />
          {formatNumber(detail.rating / 100, locale, { maximumFractionDigits: 2 })} · {number(detail.ratingCount)} {c.reviews}</p>}
      </header>
      <Gallery row={selected} locale={locale} key={selected.offer.id} />
      <section className="detail-buy">
        <div className="detail-price-line" aria-live="polite"><strong>{taka(selected.offer.pricePoisha)}</strong><span>{stock(selected)}</span></div>
        {selected.promotions.map(promo => <p key={promo.payment} className="detail-promo">
          {taka(selected.offer.pricePoisha - promo.discountPoisha)} · {cart.payments[promo.payment]} ({c.promotion} {taka(promo.discountPoisha)})
        </p>)}
        <fieldset className="detail-variants"><legend>{c.variant}</legend>
          <div>{variants.map(variant => {
            const rows = detail.offers.filter(row => row.variant.id === variant.id);
            return <button key={variant.id} type="button" aria-pressed={selected.variant.id === variant.id}
              onClick={() => { if (selected.variant.id !== variant.id) choose(rows[0]); }}>{variant.name}{!rows.some(row => row.offer.available) && <small>{catalog.outOfStock}</small>}</button>;
          })}</div>
        </fieldset>
        <div className="detail-vendor"><p className="detail-muted">{c.soldBy}</p><h2>{selected.shop.name}</h2>
          <Verification row={selected} locale={locale} />
          {selected.performance?.ratingHundredths != null && <p>{c.vendorRating} · {formatNumber(selected.performance.ratingHundredths / 100, locale, { maximumFractionDigits: 2 })}/{number(5)}</p>}
          {selected.performance?.onTimeDispatchBasisPoints != null && <p>{c.dispatch} · {formatNumber(selected.performance.onTimeDispatchBasisPoints / 10_000, locale, { style: "percent" })}</p>}
          {selected.shop.description && <p>{selected.shop.description}</p>}
        </div>
        {selected.offer.available && <div className="detail-delivery">
          <h2><Truck size={20} aria-hidden /> {c.delivery}</h2>
          <label>{c.area}<select aria-label={c.area} value={detail.area} onChange={event => changeArea(event.target.value)}>
            {detail.areas.map(area => <option key={area.id} value={area.id}>{area.label[locale]}</option>)}
          </select></label>
          <Delivery row={selected} locale={locale} />
        </div>}
        <div className="detail-purchase">
          {!selected.offer.available && <p className="detail-purchase-stock">{catalog.outOfStock}</p>}
          <CartForm key={selected.offer.id} locale={locale} label={cart.add} statusLabel={cart.added} primary
            intent={{ action: "add", offerId: selected.offer.id, quantity: 1, expectedPricePoisha: selected.offer.pricePoisha }}
            disabled={!selected.offer.available} />
          {selected.offer.available && selected.delivery.deliveredPoisha !== null ?
            <Link className="cart-button detail-now" prefetch={false} href={buyHref}>{c.buyNow}</Link> :
            <button type="button" className="cart-button detail-now" disabled>{c.buyNow}</button>}
        </div>
      </section>
    </div>
    {offers.length > 1 && <section className="detail-section detail-offers">
      <h2>{c.vendors} <span className="detail-muted">({number(offers.length)})</span></h2>
      <ul>{offers.map(row => <li key={row.offer.id}>
        <button className="detail-offer" type="button" aria-pressed={row.offer.id === selected.offer.id}
          onClick={() => choose(row)} data-offer-id={row.offer.id}>
          <span><strong>{row.shop.name}</strong><Verification row={row} locale={locale} />
            <small>{stock(row)}</small>{row.offer.id === preferred && row.offer.available && row.delivery.deliveredPoisha !== null && <small>{c.recommended}</small>}</span>
          <span className="detail-offer-price"><strong>{taka(row.offer.pricePoisha)}</strong>
            {row.offer.available && row.delivery.standardFeePoisha !== null && <small>{cart.standardFee} · {row.delivery.standardFeePoisha === 0 ? cart.free : taka(row.delivery.standardFeePoisha)}</small>}
            <small>{row.offer.id === selected.offer.id ? c.selected : c.selectOffer}</small></span>
        </button>
      </li>)}</ul>
    </section>}
    <ProductSpecifications row={selected} locale={locale} areaNames={[detail.area, areaLabel.label.en, areaLabel.label.bn]}
      initialSearch={params.get("q")?.slice(0, 120) ?? ""} />
    <section className="detail-section"><h2>{c.policies}</h2><p>{selected.shop.policies || c.noPolicies}</p>
      {warranty.map(spec => <p key={spec.field.key}>{spec.field.label[locale]} · {displaySpec(spec.value, locale)} {spec.field.unit} <small className="detail-muted">({spec.source === "brand" ? catalog.brandVerified : catalog.vendorListed})</small></p>)}
    </section>
    <section className="detail-section"><h2>{c.reviews}</h2>
      {detail.rating === null ? <p>{c.noReviews}</p> : <p>{formatNumber(detail.rating / 100, locale, { maximumFractionDigits: 2 })}/{number(5)} · {number(detail.ratingCount)}</p>}
      {detail.reviews.length > 0 && <ul className="fulfillment-list">{detail.reviews.map((review, index) => <li key={index}><div>
        <strong>{number(review.rating)}/{number(5)} · {c.reviews}</strong><p>{review.body}</p></div></li>)}</ul>}
    </section>
  </article>;
}

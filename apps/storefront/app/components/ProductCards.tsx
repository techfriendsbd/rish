import { BadgeCheck, Package, Star, Truck } from "lucide-react";
import Link from "next/link";
import { formatNumber, formatTaka, type Locale } from "@rish/core/i18n";
import type { ProductCardData } from "@rish/core/storefront/search";
import { storefrontCopy } from "@rish/core/storefront/copy";

export function ProductCards({ cards, locale, area, earlier = 0, context }: {
  cards: ProductCardData[]; locale: Locale; area: string; earlier?: number; context?: { q?: string; area?: string };
}) {
  const copy = storefrontCopy[locale];
  const number = (n: number) => formatNumber(n, locale);
  return <ul className="store-products" aria-label={copy.catalog}>
    {cards.map((card, index) => {
      const days = card.delivery?.days;
      const range = days && (days[0] === days[1] ? number(days[0]) : `${number(days[0])}–${number(days[1])}`);
      const params = new URLSearchParams();
      if (context?.q) params.set("q", context.q);
      if (context?.area) params.set("area", context.area);
      const href = `/catalog/${card.id}${params.size ? "?" + params : ""}`;
      return <li key={card.id} className="store-product" data-earlier={index < earlier ? "true" : undefined}>
        <Link href={href} className="store-product-link" prefetch={false}>
          <div className="store-product-photo">
            {card.photo ?
              <picture><source media="(max-width: 640px)" srcSet={`${card.photo}?w=160 160w, ${card.photo}?w=320 320w`} sizes="45vw" />
                {/* eslint-disable-next-line @next/next/no-img-element -- responsive approved upload endpoint */}
                <img src={`${card.photo}?w=320`} srcSet={[320, 480, 640].map(width => `${card.photo}?w=${width} ${width}w`).join(", ")} sizes="280px" width={240} height={180} alt="" loading={index < 2 && earlier === 0 ? "eager" : "lazy"} fetchPriority={index === 0 && earlier === 0 ? "high" : "auto"} decoding="async" /></picture>
              : <Package size={30} strokeWidth={1.25} aria-hidden />}
          </div>
          <span className="store-product-name">{card.title}</span>
        </Link>
        {card.variant !== card.title && <p className="store-product-meta">{card.variant}</p>}
        <p className="store-product-price">{formatTaka(card.pricePoisha, locale)}</p>
        <p className="store-product-vendor">{card.shop.name}</p>
        {(card.shop.verified || card.shop.official) && <p className="store-product-status">
          <BadgeCheck size={15} aria-hidden />{card.shop.official && card.shop.verified ? copy.verifiedOfficial :
            card.shop.official ? copy.official : copy.verified}
        </p>}
        {card.rating !== null && <p className="store-product-status">
          <Star size={15} aria-hidden />{copy.ratingValue(formatNumber(card.rating / 100, locale, { maximumFractionDigits: 2 }), number(card.ratingCount))}
        </p>}
        <p className="store-product-status">
          {card.inStock && <Truck size={15} aria-hidden />}
          {!card.inStock ? copy.soldOut : range ? copy.standardEstimate(area, range) : copy.noDelivery(area)}
        </p>
        {card.delivery?.feePoisha != null && <p className="store-product-meta">
          {card.delivery.feePoisha === 0 ? copy.free : copy.deliveryFee(formatTaka(card.delivery.feePoisha, locale))}
        </p>}
        {card.alternate && <p className="store-product-meta store-product-alternate">
          {card.alternate.count === 1 ? copy.oneOtherOffer(formatTaka(card.alternate.fromPoisha, locale)) :
            copy.otherOffers(number(card.alternate.count), formatTaka(card.alternate.fromPoisha, locale))}
        </p>}
      </li>;
    })}
  </ul>;
}

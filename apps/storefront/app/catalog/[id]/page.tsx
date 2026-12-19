import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicProductName } from "@rish/core/storefront/seo";
import { readProductDetail } from "@rish/core/storefront/detail";
import { getPreferences } from "@rish/core/server-preferences";
import { uuidSchema } from "@rish/core/vendor/http";
import { ProductView } from "../../components/ProductView";
import { ProductDetail } from "../../components/ProductDetail";
import { StorefrontRetry } from "../../components/StorefrontRetry";
import { detailCopy } from "../../components/detail-copy";

export async function generateMetadata({ params }: PageProps<"/catalog/[id]">): Promise<Metadata> {
  const { id } = await params;
  const name = uuidSchema.safeParse(id).success ? await publicProductName(id).catch(() => undefined) : undefined;
  return name ? { title: `${name} | Rish`, description: `${name} · Rish`, alternates: { canonical: `https://rish.bd/catalog/${id}` }, robots: { index: true, follow: true } } : { robots: { index: false, follow: true } };
}

export default async function Page({ params, searchParams }: PageProps<"/catalog/[id]">) {
  const [{ locale }, { id }, query] = await Promise.all([getPreferences(), params, searchParams]);
  if (!uuidSchema.safeParse(id).success) notFound();
  const detail = await readProductDetail(id, typeof query.area === "string" ? query.area : undefined).catch(error => {
    console.error("Unable to read product detail", error instanceof Error ? error.name : "Unknown");
    return undefined;
  });
  if (detail === undefined) return <div className="store-state"><h1>{detailCopy[locale].unavailable}</h1>
    <StorefrontRetry label={detailCopy[locale].retry} pendingLabel={detailCopy[locale].loading} /></div>;
  if (!detail) notFound();
  const jsonLd = { "@context": "https://schema.org", "@type": "Product", name: detail.product.name,
    ...(detail.brand ? { brand: { "@type": "Brand", name: detail.brand } } : {}),
    image: [...new Set(detail.offers.flatMap(row => row.offer.photos.map(photo => "https://rish.bd" + photo.url)))],
    offers: detail.offers.map(row => ({ "@type": "Offer", priceCurrency: "BDT", price: row.offer.pricePoisha / 100,
      availability: row.offer.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: row.shop.name }, url: `https://rish.bd/catalog/${id}?offer=${row.offer.id}` })),
    ...(detail.rating !== null && detail.ratingCount > 0 ? { aggregateRating: { "@type": "AggregateRating",
      ratingValue: detail.rating / 100, reviewCount: detail.ratingCount } } : {}) };
  return <><ProductView id={id} /><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    <ProductDetail detail={detail} locale={locale} /></>;
}

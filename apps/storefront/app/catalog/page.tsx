import Link from "next/link";
import { publicCatalog } from "@rish/core/catalog";
import { catalogCopy } from "@rish/core/catalog/copy";
import { getPreferences } from "@rish/core/server-preferences";
import { formatNumber, formatTaka } from "@rish/core/i18n";

export default async function Page() {
  const [{ locale }, rows] = await Promise.all([getPreferences(), publicCatalog()]);
  const c = catalogCopy[locale];
  const products = new Map<string, typeof rows>();
  for (const row of rows) products.set(row.product.id, [...(products.get(row.product.id) ?? []), row]);
  return <section className="catalog-page">
    <h1>{c.catalog}</h1>
    {products.size ? <ul className="catalog-list">{[...products.values()].map(offers => {
      const row = offers[0];
      const photo = offers.find(offer => offer.offer.photos.length)?.offer.photos[0];
      return <li key={row.product.id}>
        <div className="catalog-row"><h2><Link className="auth-link" href={"/catalog/" + row.product.id}>{row.product.name}</Link></h2>
          <span className="catalog-price">{formatTaka(row.offer.pricePoisha, locale)}</span></div>
        <p>{row.category.name[locale]} {row.brand && " · " + row.brand} · {formatNumber(offers.length, locale)} {c.offers}</p>
        {photo && <>
          {/* eslint-disable-next-line @next/next/no-img-element -- moderated uploaded product image */}
          <img className="catalog-product-image" src={photo.url} width={144} height={144} alt={row.product.name} loading="lazy" />
        </>}
      </li>;
    })}</ul> : <p className="vendor-muted">{c.noCatalog}</p>}
  </section>;
}

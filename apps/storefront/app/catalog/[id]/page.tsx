import Link from "next/link";
import { notFound } from "next/navigation";
import { publicCatalog } from "@rish/core/catalog";
import { catalogCopy } from "@rish/core/catalog/copy";
import { getPreferences } from "@rish/core/server-preferences";
import { formatNumber, formatTaka } from "@rish/core/i18n";
import { SpecList } from "@rish/core/catalog/ui";
import { uuidSchema } from "@rish/core/vendor/http";
import { cartCopy } from "@rish/core/cart/copy";
import { CartForm } from "../../cart/CartForm";
import { ProductView } from "../../components/ProductView";
import { ReportForm } from "../../components/ReportForm";

export default async function Page({ params }: PageProps<"/catalog/[id]">) {
  const [{ locale }, { id }] = await Promise.all([getPreferences(), params]);
  if (!uuidSchema.safeParse(id).success) notFound();
  const rows = await publicCatalog(id);
  if (!rows.length) notFound();
  const c = catalogCopy[locale];
  return <section className="catalog-page">
    <ProductView id={id} />
    <header><Link className="auth-link" href="/catalog">{c.viewCatalog}</Link><h1>{rows[0].product.name}</h1><p>{rows[0].category.name[locale]} {rows[0].brand && " · " + rows[0].brand}</p></header>
    <h2>{c.offers}</h2>
    <ul className="catalog-list">{rows.map(row => {
      const fields = row.category.template.fields;
      const brandFields = fields.filter(field => Object.hasOwn(row.variant.brandSpecs, field.key));
      const vendorFields = fields.filter(field => !Object.hasOwn(row.variant.brandSpecs, field.key) && Object.hasOwn(row.offer.vendorSpecs, field.key));
      const stock = row.offer.available ? c.available + " (" + formatNumber(row.offer.quantity, locale) + ")" : c.outOfStock;
      return <li key={row.offer.id}>
        <div className="catalog-row"><h3>{row.shop.name} · {row.variant.name}</h3><strong className="catalog-price">{formatTaka(row.offer.pricePoisha, locale)}</strong></div>
        <p>{[row.shop.verified ? c.verified : "", row.shop.official ? c.official : "", stock].filter(Boolean).join(" · ")}</p>
        {row.offer.photos.length > 0 && <ul className="catalog-photos">{row.offer.photos.map(photo => <li key={photo.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- moderated uploaded product image */}
          <img src={photo.url} alt={row.product.name} width={120} height={120} loading="lazy" />
        </li>)}</ul>}
        {brandFields.length > 0 && <><h3>{c.brandVerified}</h3><SpecList fields={brandFields} locale={locale} values={row.variant.brandSpecs} /><p className="vendor-muted">{row.variant.verificationSource}</p></>}
        {vendorFields.length > 0 && <><h3>{c.vendorListed}</h3><SpecList fields={vendorFields} locale={locale} values={row.offer.vendorSpecs} /></>}
        <CartForm locale={locale} label={cartCopy[locale].add} statusLabel={cartCopy[locale].added} primary
          intent={{ action: "add", offerId: row.offer.id, quantity: 1, expectedPricePoisha: row.offer.pricePoisha }}
          disabled={!row.offer.available} />
        <details><summary>{c.report}</summary><ReportForm locale={locale} row={row} /></details>
      </li>;
    })}</ul>
  </section>;
}

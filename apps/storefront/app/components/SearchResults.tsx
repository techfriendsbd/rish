import { ArrowLeft, ArrowRight, SearchX, X } from "lucide-react";
import Link from "next/link";
import { formatNumber, formatTaka, type Locale } from "@rish/core/i18n";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { searchCatalog } from "@rish/core/storefront/search";
import { deliveryFilters, filterKeys, pageSize, poisha, searchHref, starFilters, type FilterKey, type SearchQuery } from "@rish/core/storefront/query";
import { FilterDialog, SortControl } from "./SearchControls";
import { ProductCards } from "./ProductCards";
import { StorefrontUnavailable } from "./StorefrontState";

type Result = Awaited<ReturnType<typeof searchCatalog>>;
type SearchProps = { locale: Locale; path: "/catalog" | "/search"; query: SearchQuery };

function categoryOptions(categories: Result["categories"]) {
  const byParent = new Map<string | null, Result["categories"]>();
  for (const category of categories) {
    const siblings = byParent.get(category.parentId) ?? [];
    siblings.push(category);
    byParent.set(category.parentId, siblings);
  }
  const seen = new Set<string>();
  function branch(parent: string | null, depth: number): { category: Result["categories"][number]; depth: number }[] {
    return (byParent.get(parent) ?? []).flatMap(category => {
      if (seen.has(category.id)) return [];
      seen.add(category.id);
      return [{ category, depth }, ...branch(category.id, depth + 1)];
    });
  }
  return branch(null, 0);
}

function FilterForm({ path, query, result, locale }: SearchProps & { result: Result }) {
  const copy = storefrontCopy[locale];
  const number = (n: number) => formatNumber(n, locale);
  const priceInput = (amount?: string) => amount ? formatNumber(Number(amount), locale, { useGrouping: false, maximumFractionDigits: 2 }) : "";
  return <form action={path} className="store-filter-form">
    {query.q && <input type="hidden" name="q" value={query.q} />}
    {query.sort && <input type="hidden" name="sort" value={query.sort} />}
    <div className="store-filter-fields">
      <label>{copy.category}
        <select name="category" defaultValue={query.category ?? ""}>
          <option value="">{copy.allCategories}</option>
          {query.category && !result.categories.some(category => category.slug === query.category) &&
            <option value={query.category}>{query.category}</option>}
          {categoryOptions(result.categories).map(({ category, depth }) => <option key={category.slug} value={category.slug}>
            {`${"  ".repeat(Math.min(depth, 4))}${category.name[locale]} (${number(category.count)})`}
          </option>)}
        </select>
      </label>
      <label>{copy.brand}
        <select name="brand" defaultValue={query.brand ?? ""}>
          <option value="">{copy.allBrands}</option>
          {query.brand && !result.brands.some(brand => brand.slug === query.brand) && <option value={query.brand}>{query.brand}</option>}
          {result.brands.map(brand => <option key={brand.slug} value={brand.slug}>{brand.name}</option>)}
        </select>
      </label>
      <fieldset className="store-filter-price">
        <legend>{copy.price}</legend>
        <label>{copy.min}<input name="min" inputMode="decimal" maxLength={11} defaultValue={priceInput(query.min)} pattern="[0-9০-৯]{1,8}(\.[0-9০-৯]{1,2})?" /></label>
        <label>{copy.max}<input name="max" inputMode="decimal" maxLength={11} defaultValue={priceInput(query.max)} pattern="[0-9০-৯]{1,8}(\.[0-9০-৯]{1,2})?" /></label>
      </fieldset>
      <label>{copy.rating}
        <select name="rating" defaultValue={query.rating ?? ""}>
          <option value="">{copy.anyRating}</option>
          {starFilters.map(rating => <option key={rating} value={rating}>{copy.starsUp(number(Number(rating)))}</option>)}
        </select>
      </label>
      <label>{copy.area}
        <select name="area" defaultValue={result.area}>
          {result.areas.map(area => <option key={area.slug} value={area.slug}>{area.name[locale]}</option>)}
        </select>
      </label>
      <label>{copy.delivery}
        <select name="delivery" defaultValue={query.delivery ?? ""}>
          <option value="">{copy.anyDelivery}</option>
          {deliveryFilters.map(delivery => <option key={delivery} value={delivery}>{copy[delivery]}</option>)}
        </select>
      </label>
      <label>{copy.shipFrom}
        <select name="shipFrom" defaultValue={query.shipFrom ?? ""}>
          <option value="">{copy.anyOrigin}</option>
          {query.shipFrom && !result.origins.some(origin => origin.slug === query.shipFrom) && <option value={query.shipFrom}>{query.shipFrom}</option>}
          {result.origins.map(origin => <option key={origin.slug} value={origin.slug}>{origin.name[locale]}</option>)}
        </select>
      </label>
      <label className="store-checkbox">
        <input type="checkbox" name="verified" value="1" defaultChecked={!!query.verified} />{copy.verified}
      </label>
      <label className="store-checkbox">
        <input type="checkbox" name="official" value="1" defaultChecked={!!query.official} />{copy.official}
      </label>
      <label className="store-checkbox">
        <input type="checkbox" name="cod" value="1" defaultChecked={!!query.cod} />{copy.cod}
      </label>
    </div>
    <div className="store-filter-actions">
      <button className="store-primary" type="submit">{copy.apply}</button>
      {filterKeys.some(key => query[key]) && <Link className="store-text-link" prefetch={false} href={searchHref(path, { q: query.q, sort: query.sort, area: query.area })}>{copy.reset}</Link>}
    </div>
  </form>;
}

function filterLabel(key: FilterKey, query: SearchQuery, result: Result, locale: Locale) {
  const copy = storefrontCopy[locale];
  switch (key) {
    case "category": return result.categories.find(category => category.slug === query.category)?.name[locale] ?? query.category;
    case "brand": return result.brands.find(brand => brand.slug === query.brand)?.name ?? query.brand;
    case "min": return `${copy.minChip} ${formatTaka(poisha(query.min) ?? 0, locale)}`;
    case "max": return `${copy.maxChip} ${formatTaka(poisha(query.max) ?? 0, locale)}`;
    case "rating": return copy.starsUp(formatNumber(Number(query.rating), locale));
    case "delivery": return query.delivery && copy[query.delivery];
    case "shipFrom": return `${copy.shipFrom} · ${result.origins.find(origin => origin.slug === query.shipFrom)?.name[locale] ?? query.shipFrom}`;
    default: return copy[key];
  }
}

function Pagination({ locale, path, query, result }: SearchProps & { result: Result }) {
  const { page, pages, firstPage } = result;
  if (pages <= 1) return null;
  const copy = storefrontCopy[locale];
  const number = (n: number) => formatNumber(n, locale);
  const indices = new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages].filter(n => n > 0 && n <= pages));
  const href = (target: number, from?: number) => searchHref(path, { ...query, page: String(target), from: from && from !== target ? String(from) : undefined });
  return <>
    <nav className="store-pagination" aria-label={copy.pagination}>
      {page > 1 && <Link prefetch={false} href={href(page - 1)} aria-label={copy.previous}><ArrowLeft size={18} aria-hidden /></Link>}
      {[...indices].sort((a, b) => a - b).map((index, i, ordered) => <span key={index}>
        {index - (ordered[i - 1] ?? index) > 1 && <span className="store-page-gap" aria-hidden>…</span>}
        <Link prefetch={false} href={href(index)} aria-current={page === index ? "page" : undefined} aria-label={copy.page(number(index))}>{number(index)}</Link>
      </span>)}
      {page < pages && <Link prefetch={false} href={href(page + 1)} aria-label={copy.next}><ArrowRight size={18} aria-hidden /></Link>}
    </nav>
    {page < pages && <Link className="store-secondary store-mobile-more store-load-more" href={href(page + 1, firstPage)}
      prefetch={false} scroll={false}>{copy.loadMore}</Link>}
  </>;
}

export async function SearchResults({ locale, path, query }: SearchProps) {
  const copy = storefrontCopy[locale];
  let title = path === "/search" && query.q ? copy.searchResults : copy.catalog;
  const result = await searchCatalog(query).catch(error => {
    console.error("Unable to search public storefront catalog", error instanceof Error ? error.name : "Unknown");
    return null;
  });
  if (!result) return <div className="store-page"><h1>{title}</h1><StorefrontUnavailable locale={locale} /></div>;

  if (path === "/catalog" && query.category) title = result.categories.find(category => category.slug === query.category)?.name[locale] ?? title;
  const active = filterKeys.filter(key => query[key]);
  const area = result.areas.find(item => item.slug === result.area)?.name[locale] ?? result.area;
  const formKey = searchHref(path, { ...query, page: undefined, from: undefined });
  const filterForm = <FilterForm key={formKey} path={path} query={query} result={result} locale={locale} />;
  const clear = searchHref(path, { q: query.q, sort: query.sort, area: query.area });
  return <div className="store-page store-results">
    <header className="store-results-header">
      <h1>{title}</h1>
      {query.q && <p>{copy.resultsFor} <bdi>“{query.q}”</bdi></p>}
    </header>
    {path === "/catalog" && result.categories.length > 0 && <nav aria-label={copy.browseCategories} className="store-category-rail">
      <Link prefetch={false} href={searchHref(path, { ...query, category: undefined, page: undefined, from: undefined })}
        aria-current={!query.category ? "page" : undefined}>{copy.categoryRoot}</Link>
      {result.categories.filter(category => category.parentId === null ||
        result.categories.some(parent => parent.slug === query.category && parent.id === category.parentId))
        .map(category => <Link key={category.id} prefetch={false} aria-current={query.category === category.slug ? "page" : undefined}
          href={searchHref(path, { ...query, category: category.slug, page: undefined, from: undefined })}>{category.name[locale]}</Link>)}
    </nav>}
    <div className="store-results-layout">
      <aside className="store-filter-sidebar" aria-label={copy.filters}><h2>{copy.filters}</h2>{filterForm}</aside>
      <div className="store-results-body">
        <div className="store-results-toolbar">
          <p role="status">{copy.productCount(formatNumber(result.total, locale), result.total)}</p>
          <div className="store-results-controls">
            <FilterDialog locale={locale} count={active.length ? formatNumber(active.length, locale) : ""}>{filterForm}</FilterDialog>
            <SortControl key={formKey} locale={locale} path={path} query={query} />
          </div>
        </div>
        {active.length > 0 && <ul className="store-filter-chips" aria-label={copy.applied}>
          {active.map(key => {
            const label = filterLabel(key, query, result, locale) ?? "";
            return <li key={key}><Link prefetch={false} href={searchHref(path, { ...query, [key]: undefined, page: undefined, from: undefined })}
              aria-label={copy.remove(label)}>{label}<X size={15} aria-hidden /></Link></li>;
          })}
        </ul>}
        {result.total ? <>
          <ProductCards cards={result.results} locale={locale} area={area} context={{ q: query.q, area: query.area }} earlier={(result.page - result.firstPage) * pageSize} />
          <Pagination locale={locale} path={path} query={query} result={result} />
        </> : <section className="store-state">
          <SearchX size={26} strokeWidth={1.6} aria-hidden />
          <h2>{copy.noMatches}</h2>
          <p>{query.q || active.length ? copy.changeSearch : copy.noProducts}</p>
          {(active.length > 0 || path === "/search") && <Link className="store-secondary" prefetch={false}
            href={active.length ? clear : "/catalog"}>{active.length ? copy.reset : copy.browse}</Link>}
        </section>}
      </div>
    </div>
  </div>;
}

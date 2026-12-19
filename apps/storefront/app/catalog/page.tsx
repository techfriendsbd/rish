import type { Metadata } from "next";
import { catalogCategoryIndex } from "@rish/core/storefront/seo";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { getPreferences } from "@rish/core/server-preferences";
import { readQuery, type PageQuery } from "@rish/core/storefront/query";
import { SearchResults } from "../components/SearchResults";

export async function generateMetadata({ searchParams }: { searchParams: Promise<PageQuery> }): Promise<Metadata> {
  const [{ locale }, raw] = await Promise.all([getPreferences(), searchParams]);
  const query = readQuery(raw);
  const category = query.category ? (await catalogCategoryIndex().catch(() => [])).find(row => row.slug === query.category) : undefined;
  const canonical = "https://rish.bd/catalog" + (category ? "?" + new URLSearchParams({ category: category.slug }) : "");
  return { title: `${category?.name[locale] ?? storefrontCopy[locale].categories} | Rish`, alternates: { canonical },
    robots: { index: (!query.category || !!category) && Object.keys(raw).every(key => key === "category"), follow: true } };
}

export default async function Page({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const [{ locale }, raw] = await Promise.all([getPreferences(), searchParams]);
  return <SearchResults locale={locale} path="/catalog" query={readQuery(raw)} />;
}

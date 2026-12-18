import { getPreferences } from "@rish/core/server-preferences";
import { readQuery, type PageQuery } from "@rish/core/storefront/query";
import { SearchResults } from "../components/SearchResults";

export default async function Page({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const [{ locale }, raw] = await Promise.all([getPreferences(), searchParams]);
  return <SearchResults locale={locale} path="/catalog" query={readQuery(raw)} />;
}

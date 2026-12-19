import { getPreferences } from "@rish/core/server-preferences";
import { readQuery, type PageQuery } from "@rish/core/storefront/query";
import { SearchJourney } from "../components/SearchJourney";
import { SearchResults } from "../components/SearchResults";

export default async function Page({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const [{ locale }, raw] = await Promise.all([getPreferences(), searchParams]);
  const query = readQuery(raw);
  return <>{query.q && <SearchJourney />}<SearchResults locale={locale} path="/search" query={query} /></>;
}

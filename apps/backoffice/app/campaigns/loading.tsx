import { getPreferences } from "@rish/core/server-preferences";
import { marketplaceCopy } from "../components/MarketplaceCopy";

export default async function Loading() {
  const { locale } = await getPreferences();
  return <section className="market-page" aria-busy="true"><p role="status">{marketplaceCopy[locale].waiting}</p></section>;
}

import { getPreferences } from "@rish/core/server-preferences";
import { financeCopy } from "@rish/core/finance/copy";

export default async function Loading() {
  const { locale } = await getPreferences();
  return <section className="finance-page" aria-busy="true"><p role="status">{financeCopy[locale].loading}</p></section>;
}

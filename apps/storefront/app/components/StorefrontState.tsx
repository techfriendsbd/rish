import { getPreferences } from "@rish/core/server-preferences";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { StorefrontRetry } from "./StorefrontRetry";

export async function StorefrontLoading() {
  const { locale } = await getPreferences();
  return <div className="store-state" role="status">{storefrontCopy[locale].loading}</div>;
}

export function StorefrontUnavailable({ locale, campaigns = false }: {
  locale: keyof typeof storefrontCopy; campaigns?: boolean;
}) {
  const copy = storefrontCopy[locale];
  return <section className="store-state">
    <h2>{campaigns ? copy.campaignError : copy.searchError}</h2>
    <p>{copy.searchErrorHint}</p>
    <StorefrontRetry label={copy.retry} pendingLabel={copy.loading} />
  </section>;
}

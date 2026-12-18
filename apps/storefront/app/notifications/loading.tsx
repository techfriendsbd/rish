import { getPreferences } from "@rish/core/server-preferences";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";

export default async function Loading() {
  const { locale } = await getPreferences();
  const c = fulfillmentCopy[locale];
  return <section className="fulfillment-page" aria-busy="true"><h1>{c.orders}</h1><p role="status">{c.loading}</p></section>;
}

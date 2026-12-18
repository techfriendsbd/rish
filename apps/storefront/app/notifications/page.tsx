import { getPreferences } from "@rish/core/server-preferences";
import { storefrontCopy } from "@rish/core/storefront/copy";

export default async function Page() {
  const { locale } = await getPreferences();
  const copy = storefrontCopy[locale];
  return <div className="store-page"><h1>{copy.notifications}</h1><p className="store-state">{copy.noNotifications}</p></div>;
}

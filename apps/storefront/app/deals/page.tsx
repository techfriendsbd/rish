import { getPreferences } from "@rish/core/server-preferences";
import { readCampaignSchedule } from "@rish/core/storefront/campaigns";
import { storefrontHome } from "@rish/core/storefront/search";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { CampaignContent } from "../components/CampaignContent";
import { StorefrontUnavailable } from "../components/StorefrontState";

async function readDeals() {
  const schedule = await readCampaignSchedule();
  const ids = schedule.campaigns.flatMap(campaign => campaign.productIds);
  return { schedule, content: ids.length ? await storefrontHome(1, [], ids) : null };
}

export default async function Page() {
  const [{ locale }, result] = await Promise.all([getPreferences(), readDeals().catch(error => {
    console.error("Unable to load storefront deals", error instanceof Error ? error.name : "Unknown");
    return null;
  })]);
  const copy = storefrontCopy[locale];
  return <div className="store-page">
    <h1>{copy.deals}</h1>
    {result ? <CampaignContent schedule={result.schedule} featured={result.content?.featured ?? []}
      locale={locale} area={result.content?.area[locale] ?? ""} /> : <StorefrontUnavailable locale={locale} campaigns />}
  </div>;
}

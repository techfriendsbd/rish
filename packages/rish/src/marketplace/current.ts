import { desc } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { marketplaceSettings } from "@rish/db/backoffice-schema";
import type { IdentityTransaction } from "../auth/identity-store";
import { getPricingSettings } from "../cart/settings";
import { getFinanceSettings } from "../finance/settings";
import { returnWindowDays } from "../fulfillment/contracts";
import { draftRankingWeights, rankingWeightsSchema } from "../storefront/detail-contracts";
import { marketplacePolicySchema, type MarketplacePolicy } from "./contracts";

type Reader = IdentityTransaction | ReturnType<typeof getDatabase>;
export function environmentPolicy(): MarketplacePolicy {
  return { pricing: getPricingSettings(), finance: getFinanceSettings(), returnWindowDays: returnWindowDays(),
    ranking: rankingWeightsSchema.parse({ ...draftRankingWeights,
      ...(process.env.RISH_OFFER_RANKING_WEIGHTS ? JSON.parse(process.env.RISH_OFFER_RANKING_WEIGHTS) : {}) }) };
}

export async function currentMarketplacePolicy(db: Reader = getDatabase()) {
  const [version] = await db.select().from(marketplaceSettings)
    .orderBy(desc(marketplaceSettings.effectiveAt), desc(marketplaceSettings.id)).limit(1);
  const baseline = environmentPolicy();
  if (!version) return { id: null, effectiveAt: null, value: baseline };
  const saved = marketplacePolicySchema.parse(version.value);
  // Provider methods, promotions and processor terms remain deployment-owned.
  const value = { ...saved, pricing: { ...saved.pricing, vouchers: baseline.pricing.vouchers, promotions: baseline.pricing.promotions,
    enabledPayments: [...baseline.pricing.enabledPayments.filter(method => method !== "cod"), ...saved.pricing.enabledPayments.filter(method => method === "cod")] },
    finance: { ...saved.finance, onlineProcessingFeeBps: baseline.finance.onlineProcessingFeeBps, payoutWeekday: baseline.finance.payoutWeekday } };
  return { id: version.id, effectiveAt: version.effectiveAt, value };
}

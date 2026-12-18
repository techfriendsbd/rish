import { and, asc, desc, eq, exists, gt, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { inventory, offers, variants } from "@rish/db/catalog-schema";
import { shops } from "@rish/db/vendor-schema";
import { publicOfferCondition } from "../catalog/visibility";
import { campaigns, campaignProducts } from "@rish/db/storefront-schema";

export type PublicCampaign = {
  id: string;
  kind: "hero" | "flash";
  title: { en: string; bn: string };
  description: { en: string; bn: string };
  endsAt: number;
  fixture: boolean;
  productIds: string[];
};

export type CampaignSchedule = {
  serverNow: number;
  nextChangeAt: number | null;
  campaigns: PublicCampaign[];
};

export async function readCampaignSchedule(): Promise<CampaignSchedule> {
  return getDatabase().transaction(async tx => {
    const serverNow = Date.now();
    const rows = await tx.select().from(campaigns)
      .where(and(eq(campaigns.published, true), gt(campaigns.endsAt, new Date(serverNow))))
      .orderBy(desc(campaigns.startsAt), asc(campaigns.id));
    let nextChangeAt = Infinity;
    const active = new Map<PublicCampaign["kind"], Omit<PublicCampaign, "productIds">>();
    for (const { id, kind, title, description, startsAt, endsAt, fixture } of rows) {
      if (startsAt.getTime() > serverNow) {
        nextChangeAt = Math.min(nextChangeAt, startsAt.getTime());
        continue;
      }
      if (active.has(kind)) continue;
      nextChangeAt = Math.min(nextChangeAt, endsAt.getTime());
      active.set(kind, { id, kind, title, description, endsAt: endsAt.getTime(), fixture });
    }

    const visibleProduct = tx.select({ one: sql`1` }).from(variants)
      .innerJoin(offers, eq(offers.variantId, variants.id)).innerJoin(shops, eq(shops.id, offers.shopId))
      .innerJoin(inventory, eq(inventory.offerId, offers.id))
      .where(and(eq(variants.productId, campaignProducts.productId), publicOfferCondition, gt(inventory.quantity, 0)));
    const entries = await Promise.all([...active.values()].map(async campaign => {
      const products = await tx.select({ id: campaignProducts.productId }).from(campaignProducts)
        .where(and(eq(campaignProducts.campaignId, campaign.id), exists(visibleProduct)))
        .orderBy(asc(campaignProducts.position), asc(campaignProducts.productId)).limit(24);
      return { ...campaign, productIds: products.map(product => product.id) };
    }));
    return { serverNow, nextChangeAt: Number.isFinite(nextChangeAt) ? nextChangeAt : null, campaigns: entries };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

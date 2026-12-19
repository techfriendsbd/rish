import { z } from "zod";
import { pricingSettingsSchema } from "../cart/settings";
import { financeSettingsSchema } from "../finance/settings";
import { rankingWeightsSchema } from "../storefront/detail-contracts";
import { districtId, divisions } from "../checkout/geography";

export const marketplacePolicySchema = z.object({
  pricing: pricingSettingsSchema,
  finance: financeSettingsSchema,
  ranking: rankingWeightsSchema,
  returnWindowDays: z.number().int().min(0).max(90)
}).strict();
export type MarketplacePolicy = z.infer<typeof marketplacePolicySchema>;

// Promotions and processor terms retain the existing provider configuration.
export const editablePricingSchema = z.strictObject(pricingSettingsSchema.shape).omit({ vouchers: true, promotions: true }).refine(value => {
  const districts = new Set(divisions.flatMap(d => d.districts.map(([name]) => districtId(name))));
  const areas = new Set(Object.keys(value.areas));
  return areas.has(value.defaultArea) && value.codMinPoisha <= value.codMaxPoisha &&
    [...areas].every(area => districts.has(area)) && Object.values(value.shopCoverage).every(coverage =>
      [...coverage.standard, ...coverage.express].every(area => areas.has(area)));
});
export const editableFinanceSchema = financeSettingsSchema.omit({ onlineProcessingFeeBps: true, payoutWeekday: true });
const reason = z.string().trim().min(1).max(500);
export const settingsChangeSchema = z.object({
  version: z.uuid().nullable(), reason,
  pricing: editablePricingSchema.optional(), finance: editableFinanceSchema.optional(),
  ranking: rankingWeightsSchema.optional(), returnWindowDays: marketplacePolicySchema.shape.returnWindowDays.optional()
}).strict().refine(value => value.pricing !== undefined || value.finance !== undefined || value.ranking !== undefined || value.returnWindowDays !== undefined);
export type SettingsChange = z.infer<typeof settingsChangeSchema>;

const localized = (max: number) => z.object({ en: z.string().trim().min(1).max(max), bn: z.string().trim().min(1).max(max) }).strict();
export const campaignChangeSchema = z.object({
  id: z.uuid().optional(), revision: z.number().int().positive().optional(),
  kind: z.enum(["hero", "flash"]), title: localized(120), description: localized(500),
  startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }),
  published: z.boolean(), fixture: z.boolean(), productIds: z.array(z.uuid()).max(24), reason
}).strict().refine(c => Boolean(c.id) === Boolean(c.revision) && new Date(c.startsAt) < new Date(c.endsAt) &&
  new Set(c.productIds).size === c.productIds.length && (c.kind !== "flash" || c.productIds.length > 0));
export type CampaignChange = z.infer<typeof campaignChangeSchema>;

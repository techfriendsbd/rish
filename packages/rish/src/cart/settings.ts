import { z } from "zod";
import { areaId, paymentMethod, voucherCode } from "./contracts";

const money = z.number().int().min(0).max(2_147_483_647);
const days = z.tuple([z.number().int().min(0).max(365), z.number().int().min(0).max(365)])
  .refine(([min, max]) => min <= max);
const discount = z.discriminatedUnion("type", [
  z.object({ type: z.literal("fixed"), poisha: money }),
  z.object({ type: z.literal("percent"), basisPoints: z.number().int().min(0).max(10_000), capPoisha: money.optional() })
]);
const areas = z.record(areaId, z.object({
  label: z.object({ en: z.string().min(1), bn: z.string().min(1) }),
  standardDays: days.nullable(), expressDays: days.nullable(), cod: z.boolean()
}));

export const pricingSettingsSchema = z.object({
  defaultArea: areaId,
  standardFeePoisha: money,
  freeStandardFromPoisha: money,
  expressSurchargePoisha: money,
  codFeePoisha: money,
  codMinPoisha: money,
  codMaxPoisha: money,
  areas,
  shopCoverage: z.record(z.uuid(), z.object({ standard: z.array(areaId), express: z.array(areaId) })),
  enabledPayments: z.array(paymentMethod),
  shopDispatchCutoffs: z.record(z.uuid(), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).default({}),
  vouchers: z.record(voucherCode, z.object({
    scope: z.enum(["shop", "platform"]), shopIds: z.array(z.uuid()).optional(),
    minimumPoisha: money, discount
  }).refine(voucher => voucher.scope !== "shop" || voucher.shopIds?.length === 1)),
  promotions: z.partialRecord(paymentMethod, z.object({ discount, capPoisha: money }))
}).strict().refine(settings => Object.hasOwn(settings.areas, settings.defaultArea) && settings.codMinPoisha <= settings.codMaxPoisha);

export type PricingSettings = z.infer<typeof pricingSettingsSchema>;

// Draft checkout inputs owned by D-11 and D-13. The standalone sample estimator has its own data.
export const draftPricingSettings: PricingSettings = {
  defaultArea: "dhaka",
  standardFeePoisha: 6_000,
  freeStandardFromPoisha: 200_000,
  expressSurchargePoisha: 10_000,
  codFeePoisha: 2_000,
  codMinPoisha: 0,
  codMaxPoisha: 1_000_000,
  areas: {
    dhaka: { label: { en: "Dhaka", bn: "ঢাকা" }, standardDays: [2, 3], expressDays: [1, 1], cod: true },
    chattogram: { label: { en: "Chattogram", bn: "চট্টগ্রাম" }, standardDays: [3, 5], expressDays: null, cod: false }
  },
  shopCoverage: {},
  enabledPayments: ["online", "cod"],
  shopDispatchCutoffs: {},
  vouchers: {},
  promotions: {}
};

let settings: PricingSettings | undefined;
export function getPricingSettings() {
  return settings ??= pricingSettingsSchema.parse({ ...draftPricingSettings,
    ...(process.env.RISH_PRICING_SETTINGS ? JSON.parse(process.env.RISH_PRICING_SETTINGS) : {}) });
}

import { z } from "zod";
import { areaId, maxCartQuantity } from "../cart/contracts";
import type { SpecField, SpecTemplate, SpecValue, SpecValues } from "@rish/db/catalog-schema";

export const rankingWeightsSchema = z.object({
  price: z.number().min(0).max(100), rating: z.number().min(0).max(100),
  dispatch: z.number().min(0).max(100), stock: z.number().min(0).max(100),
  verification: z.number().min(0).max(100)
}).strict().refine(weights => Object.values(weights).some(weight => weight > 0));

export const draftRankingWeights = { price: 60, rating: 15, dispatch: 10, stock: 5, verification: 10 };
export type RankingWeights = z.infer<typeof rankingWeightsSchema>;

export type RankableOffer = {
  offer: { id: string; pricePoisha: number; quantity: number };
  shop: { verified: boolean; official: boolean };
  delivery: { deliveredPoisha: number | null };
  performance: { ratingHundredths: number | null; onTimeDispatchBasisPoints: number | null } | null;
};

export function rankOffers<T extends RankableOffer>(rows: T[], weights: RankingWeights): T[] {
  const eligible = (row: T) => row.offer.quantity > 0 && row.delivery.deliveredPoisha !== null;
  const cheapest = rows.reduce((minimum, row) => eligible(row) ? Math.min(minimum, row.delivery.deliveredPoisha!) : minimum, Infinity);
  const score = (row: T) =>
    weights.price * (eligible(row) ? cheapest / row.delivery.deliveredPoisha! : 0) +
    weights.rating * (row.performance?.ratingHundredths ?? 300) / 500 +
    weights.dispatch * (row.performance?.onTimeDispatchBasisPoints ?? 5000) / 10000 +
    weights.stock * Math.min(1, row.offer.quantity / 10) +
    weights.verification * (row.shop.official ? 1 : row.shop.verified ? 0.5 : 0);
  return [...rows].sort((a, b) => Number(eligible(b)) - Number(eligible(a)) ||
    Number(b.offer.quantity > 0) - Number(a.offer.quantity > 0) ||
    score(b) - score(a) || a.offer.pricePoisha - b.offer.pricePoisha || a.offer.id.localeCompare(b.offer.id));
}

export type EffectiveSpec = { field: SpecField; value: SpecValue; source: "brand" | "vendor" };
export function effectiveSpecs(template: SpecTemplate, brand: SpecValues, vendor: SpecValues): EffectiveSpec[] {
  return template.fields.flatMap((field): EffectiveSpec[] => Object.hasOwn(brand, field.key) ?
    [{ field, value: brand[field.key], source: "brand" }] : Object.hasOwn(vendor, field.key) ?
      [{ field, value: vendor[field.key], source: "vendor" }] : []);
}

export function normalizeSpecText(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6)).trim();
}

export function specMatches(spec: EffectiveSpec, query: string, display: string) {
  const terms = normalizeSpecText(query).split(/\s+/).filter(Boolean);
  const { field, value } = spec;
  const text = normalizeSpecText([field.key, field.label.en, field.label.bn, field.group.en, field.group.bn,
    field.help.en, field.help.bn, ...field.synonyms, String(value), display, field.unit].join(" "));
  return terms.every(term => text.includes(term));
}

export type SpecContext = { search: string; keyOnly: boolean; areaNames: string[]; savedSize?: string };
export function contextLabels(spec: EffectiveSpec, template: SpecTemplate, context: SpecContext, display: string) {
  return template.rules.filter(rule => {
    if (rule.field !== spec.field.key || rule.value !== spec.value) return false;
    switch (rule.context) {
      case "search": return !!context.search.trim() && specMatches(spec, context.search, display);
      case "filter": return context.keyOnly && spec.field.keySpec;
      case "serviceArea": return typeof spec.value === "string" && context.areaNames.some(name =>
        normalizeSpecText(name) === normalizeSpecText(String(spec.value)));
      case "power": return true; // Staff declares the compatible value in the category rule.
      case "savedSize": return !!context.savedSize && normalizeSpecText(context.savedSize) === normalizeSpecText(String(spec.value));
    }
  }).map(rule => rule.label);
}

const intentInteger = (max: number) => z.union([z.number().int().positive().max(max),
  z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().positive().max(max))]);

export const buyNowIntentSchema = z.object({
  productId: z.uuid(), variantId: z.uuid(), offerId: z.uuid(),
  quantity: intentInteger(maxCartQuantity),
  expectedPricePoisha: intentInteger(2_147_483_647),
  area: areaId
}).strict();
export type BuyNowIntent = z.infer<typeof buyNowIntentSchema>;
export function buyNowHref(intent: BuyNowIntent) {
  return "/checkout?" + new URLSearchParams({ intent: "buy-now", ...Object.fromEntries(
    Object.entries(intent).map(([key, value]) => [key, String(value)])) });
}

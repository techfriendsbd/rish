import { describe, expect, it } from "vitest";
import { buyNowIntentSchema, contextLabels, draftRankingWeights, effectiveSpecs, rankOffers, specMatches } from "../packages/rish/src/storefront/detail-contracts";
import type { SpecField, SpecTemplate } from "../packages/db/src/catalog-schema";

const field: SpecField = { key: "power", label: { en: "Power", bn: "ক্ষমতা" }, group: { en: "Electrical", bn: "বৈদ্যুতিক" },
  type: "number", unit: "W", required: true, keySpec: true, synonyms: ["watt", "ওয়াট"], help: { en: "", bn: "" }, options: [] };
const template: SpecTemplate = { fields: [field], synonyms: [], rules: [
  { field: "power", context: "power", value: 40, label: { en: "Compatible", bn: "সামঞ্জস্যপূর্ণ" } },
  { field: "power", context: "search", value: 40, label: { en: "Matches search", bn: "অনুসন্ধানে মিল" } }
] };

describe("product detail", () => {
  it("ranks delivery-eligible stock first and uses configurable price and performance weights", () => {
    const row = (id: string, price: number, delivered: number | null, quantity: number, rating: number) => ({
      offer: { id, pricePoisha: price, quantity }, delivery: { deliveredPoisha: delivered },
      shop: { verified: true, official: false }, performance: { ratingHundredths: rating, onTimeDispatchBasisPoints: 9000 }
    });
    const rows = [row("uncovered", 80, null, 8, 500), row("sold", 20, 20, 0, 500),
      row("price", 100, 160, 8, 200), row("delivered", 140, 140, 8, 500)];
    expect(rankOffers(rows, draftRankingWeights).map(row => row.offer.id)).toEqual(["delivered", "price", "uncovered", "sold"]);
    expect(rankOffers(rows, { ...draftRankingWeights, price: 0, rating: 100 })[0].offer.id).toBe("delivered");
  });
  it("prefers brand values, searches localized digits and synonyms, and applies only matching rule values", () => {
    const [spec] = effectiveSpecs(template, { power: 40 }, { power: 45 });
    expect(spec).toMatchObject({ value: 40, source: "brand" });
    expect(specMatches(spec, "ওয়াট ৪০", "৪০ W")).toBe(true);
    expect(specMatches(spec, "45", "40 W")).toBe(false);
    expect(contextLabels(spec, template, { search: "watt", keyOnly: false, areaNames: [] }, "40 W").map(label => label.en)).toEqual(["Compatible", "Matches search"]);
    const [vendor] = effectiveSpecs(template, {}, { power: 45 });
    expect(contextLabels(vendor, template, { search: "watt", keyOnly: false, areaNames: [] }, "45 W")).toEqual([]);
  });
  it("rejects malformed or excessive buy-now quantities", () => {
    const uuid = "00000000-0000-4000-8000-000000000001";
    const intent = { productId: uuid, variantId: uuid, offerId: uuid, quantity: "1", expectedPricePoisha: "100", area: "dhaka" };
    expect(buyNowIntentSchema.parse(intent).quantity).toBe(1);
    expect(buyNowIntentSchema.safeParse({ ...intent, quantity: "10001" }).success).toBe(false);
    expect(buyNowIntentSchema.safeParse({ ...intent, variantId: "bad" }).success).toBe(false);
  });
});

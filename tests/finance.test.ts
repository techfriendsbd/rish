import { describe, expect, it } from "vitest";
import { balanceEligibility, dhakaCutoff, earningsAmounts, percentage, settlementSnapshot, weeklySchedule } from "../packages/rish/src/finance/calculate";
import { draftFinanceSettings } from "../packages/rish/src/finance/settings";
import { financeActionSchema, parseAdjustmentPoisha } from "../packages/rish/src/finance/contracts";
import type { OrderLine, ParcelAmounts } from "../packages/db/src/order-schema";

const now = new Date("2026-12-19T12:00:00Z");
const line: OrderLine = { offerId: "offer-1", productId: "product-1", variantId: "variant-1", name: "Test",
  shopId: "shop-1", shopName: "Shop", variant: "Default", quantity: 2, pricePoisha: 100_001 };
const amounts: ParcelAmounts = { subtotalPoisha: 200_002, standardFeePoisha: 6000, expressPoisha: 2003, codPoisha: 0,
  shopDiscountPoisha: 10001, platformDiscountPoisha: 5001, promotionPoisha: 3001, totalPoisha: 190002 };

describe("draft finance policy", () => {
  it("snapshots shop overrides ahead of category rates and rounds integer poisha", () => {
    expect(percentage(100_001, 800)).toBe(8000);
    const categories = new Map([[line.productId, "category-1"]]);
    const settings = { ...draftFinanceSettings, categoryCommissionBps: { "category-1": 800 }, shopCommissionBps: { "shop-1": 1500 }, onlineProcessingFeeBps: 250 };
    const snapshot = settlementSnapshot([line], amounts, "online", categories, settings, "checkout", now);
    expect(snapshot.commissionLines[0]).toMatchObject({ grossPoisha: 200_002, rateBps: 1500, commissionPoisha: 30_000 });
    expect(snapshot.processingFeePoisha).toBe(4750);
    const category = settlementSnapshot([line], amounts, "cod", categories, { ...settings, shopCommissionBps: {} }, "checkout", now);
    expect(category.commissionLines[0].rateBps).toBe(800);
    expect(category.processingFeePoisha).toBe(0);
  });
  it("preserves actual checkout allocations and reverses only the returned parcel", () => {
    const snapshot = settlementSnapshot([line], amounts, "online", new Map(), draftFinanceSettings, "checkout", now);
    const input = { amounts, snapshot, collectedPoisha: amounts.totalPoisha!, refundPoisha: 0, refundRecordedPoisha: 0, adjustmentPoisha: 101 };
    const delivered = earningsAmounts({ ...input, fulfillmentState: "delivered" });
    expect(delivered.customerTotalPoisha).toBe(190_002);
    expect(delivered.platformFundingPoisha).toBe(8002);
    expect(delivered.deliveryFeesPoisha).toBe(8003);
    expect(delivered.netPoisha).toBe(200_002 - 10001 - 20000 + 101);
    const returned = earningsAmounts({ ...input, adjustmentPoisha: 0, fulfillmentState: "returned", refundPoisha: 190002, refundRecordedPoisha: 190002 });
    expect(returned.netPoisha).toBe(0);
    expect(returned.refundRecordedPoisha).toBe(190002);
    expect(delivered.netPoisha + returned.netPoisha).toBe(delivered.netPoisha);
  });
  it("releases an individual parcel strictly after its return window and funding", () => {
    const deliveredAt = new Date("2026-12-12T12:00:00Z");
    const input = { placed: true, state: "delivered" as const, deliveredAt, returnWindowDays: 7, fundsAt: deliveredAt, policyAt: deliveredAt,
      adjustmentAt: null, returnDecisionAt: null, issues: [], netPoisha: 100_000, prepared: false };
    expect(balanceEligibility(input, now).balanceState).toBe("held");
    expect(balanceEligibility(input, new Date(now.getTime() + 1)).balanceState).toBe("eligible");
    expect(balanceEligibility({ ...input, fundsAt: null }, new Date(now.getTime() + 1)).balanceState).toBe("held");
    expect(balanceEligibility({ ...input, state: "return_requested" }, new Date(now.getTime() + 1)).balanceState).toBe("held");
    expect(balanceEligibility({ ...input, issues: ["cod_under"] }, new Date(now.getTime() + 1)).balanceState).toBe("review");
  });
  it("uses a weekly Dhaka cutoff and validates signed poisha amounts", () => {
    expect(weeklySchedule(now, 4)).toEqual({ latestCutoff: "2026-12-17", nextCutoff: "2026-12-24" });
    expect(dhakaCutoff("2026-12-17")?.toISOString()).toBe("2026-12-16T18:00:00.000Z");
    expect(dhakaCutoff("2026-02-31")).toBeNull();
    expect(parseAdjustmentPoisha("-১২.৩৪")).toBe(-1234);
    expect(parseAdjustmentPoisha("1.005")).toBeNull();
    expect(financeActionSchema.safeParse({ action: "record_cod", provider: "Fixture", reference: "line", amountPoisha: 0 }).success).toBe(false);
  });
});

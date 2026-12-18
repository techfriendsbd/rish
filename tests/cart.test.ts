import { describe, expect, it } from "vitest";
import { mergeLines } from "../packages/rish/src/cart/service";
import { priceCart } from "../packages/rish/src/cart/pricing";
import { draftPricingSettings, pricingSettingsSchema } from "../packages/rish/src/cart/settings";
import type { QuoteInput } from "../packages/rish/src/cart/contracts";

const shops = ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002", "10000000-0000-4000-8000-000000000003"];
const lines = [249_000, 119_000, 135_000].map((unitPoisha, i) => ({
  unitPoisha, shopId: shops[i], quantity: 1, offerId: String(i)
}));
const draft: QuoteInput = { area: "dhaka", speed: "standard", payment: "online", vouchers: [] };
const quote = (input: Partial<QuoteInput> = {}, settings = draftPricingSettings) => priceCart(lines, { ...draft, ...input }, settings);

describe("cart pricing", () => {
  it("reconciles the three-shop PRD estimates and allocates order-level charges", () => {
    const standard = quote();
    expect(standard.groups.map(group => group.freeStandardRemainingPoisha)).toEqual([0, 81_000, 65_000]);
    expect(standard.groups.map(group => group.standardFeePoisha)).toEqual([0, 6_000, 6_000]);
    expect(standard.totalPoisha).toBe(515_000);
    const express = quote({ speed: "express" });
    const cod = quote({ payment: "cod" });
    expect(express.totalPoisha).toBe(525_000);
    expect(cod.totalPoisha).toBe(517_000);
    for (const priced of [standard, express, cod]) {
      expect(priced.groups.reduce((sum, group) => sum + group.totalPoisha!, 0)).toBe(priced.totalPoisha);
    }
  });

  it("qualifies on the exact gross threshold and retains the threshold after vouchers", () => {
    const settings = pricingSettingsSchema.parse({ ...draftPricingSettings,
      vouchers: { SHOP: { scope: "shop", shopIds: [shops[0]], minimumPoisha: 200_000, discount: { type: "fixed", poisha: 1 } } }
    });
    const input = { ...draft, vouchers: ["SHOP"] };
    const oneShop = { ...lines[0], unitPoisha: 200_000 };
    expect(priceCart([oneShop], input, settings).totalPoisha).toBe(199_999);
    const short = priceCart([{ ...oneShop, unitPoisha: 199_999 }], input, settings);
    expect(short.groups[0].freeStandardRemainingPoisha).toBe(1);
    expect(short.totalPoisha).toBe(205_999);
    expect(short.voucherResults[0].reason).toBe("voucherMinimum");
  });

  it("requires every shop for Express and respects area, payment, and COD limits", () => {
    const settings = { ...draftPricingSettings, shopCoverage: { [shops[1]]: { standard: ["dhaka"], express: [] } }, codMaxPoisha: 514_999 };
    expect(quote({ speed: "express" }, settings)).toMatchObject({ expressReason: "coverage", standardReason: null, totalPoisha: null });
    expect(quote({ payment: "cod" }, settings)).toMatchObject({ codReason: "orderLimit", totalPoisha: null });
    expect(quote({ area: "chattogram", payment: "cod" })).toMatchObject({ standardReason: null, codReason: "coverage", totalPoisha: null });
    expect(quote({ area: "unknown" })).toMatchObject({ standardReason: "area", totalPoisha: null });
    expect(quote({ payment: "bkash" })).toMatchObject({ paymentReason: "disabled", totalPoisha: null });
  });

  it("applies shop vouchers first, allocates on eligible net merchandise and caps the payment promotion", () => {
    const settings = pricingSettingsSchema.parse({ ...draftPricingSettings,
      enabledPayments: ["online", "bkash"],
      vouchers: {
        ONE: { scope: "shop", shopIds: [shops[0]], minimumPoisha: 0, discount: { type: "percent", basisPoints: 333 } },
        PLATFORM: { scope: "platform", shopIds: shops.slice(0, 2), minimumPoisha: 0, discount: { type: "fixed", poisha: 101 } },
        SECOND: { scope: "platform", minimumPoisha: 0, discount: { type: "fixed", poisha: 9_000 } }
      },
      promotions: { bkash: { discount: { type: "percent", basisPoints: 1000 }, capPoisha: 2_099 } }
    });
    const result = quote({ payment: "bkash", vouchers: ["PLATFORM", "ONE", "SECOND", "INVALID"] }, settings);
    expect(result.shopDiscountPoisha).toBe(8_200);
    expect(result.groups.map(group => group.platformDiscountPoisha)).toEqual([68, 33, 0]);
    expect(result.voucherResults.map(row => row.reason)).toEqual([undefined, undefined, "voucherDuplicate", "unknownVoucher"]);
    expect(result.promotionPoisha).toBe(2_000);
    expect(result.groups.reduce((sum, group) => sum + group.totalPoisha!, 0)).toBe(result.totalPoisha);
    expect(priceCart([lines[2]], { ...draft, vouchers: ["ONE", "PLATFORM"] }, settings).voucherResults)
      .toEqual([{ code: "ONE", reason: "voucherScope" }, { code: "PLATFORM", reason: "voucherScope" }]);
  });

  it("breaks allocation ties consistently even if the input order changes", () => {
    const equal = lines.map(line => ({ ...line, unitPoisha: 10_000 })).reverse();
    const settings = pricingSettingsSchema.parse({ ...draftPricingSettings,
      vouchers: { ONE: { scope: "platform", minimumPoisha: 0, discount: { type: "fixed", poisha: 2 } } } });
    const result = priceCart(equal, { ...draft, vouchers: ["ONE"] }, settings);
    expect(result.groups.map(group => group.platformDiscountPoisha)).toEqual([0, 1, 1]);
  });
});

describe("guest merge", () => {
  it("takes the larger quantity bounded by stock, preserves the account price baseline and reports skipped offers", () => {
    const first = { offerId: "same", productId: "product", shopId: shops[0], pricePoisha: 1500, quantity: 2,
      name: "Tea", variant: "Bag", shopName: "Shop" };
    const result = mergeLines([first], [{ ...first, quantity: 5 }, { ...first, offerId: "missing" }],
      new Map([[first.offerId, { ...first, stock: 3, pricePoisha: 1600 }]]));
    expect(result.lines).toEqual([{ ...first, quantity: 3 }]);
    expect(result.notice).toMatchObject([
      { offerId: "same", added: 1, requested: 5, available: 3, capped: true },
      { offerId: "missing", added: 0, unavailable: true }
    ]);
    expect(mergeLines([{ ...first, quantity: 3 }], [first], new Map([[first.offerId, { ...first, stock: 8 }]]))
      .notice[0].added).toBe(0);
  });
});

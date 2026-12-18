import { describe, expect, it } from "vitest";
import { addressSchema, checkoutRequestSchema, holdLifetimeMs, quoteLifetimeMs } from "../packages/rish/src/checkout/contracts";

import { testAddress } from "./checkout-fixtures";

describe("checkout input", () => {
  it("validates guest email and normalizes Bangladesh phone formats", () => {
    for (const phone of ["01700000000", "+8801700000000", "০১৭০০০০০০০০", "8801700000000"]) {
      expect(addressSchema.parse({ ...testAddress, phone }).phone).toBe("+8801700000000");
    }
    expect(addressSchema.safeParse({ ...testAddress, email: "invalid" }).success).toBe(false);
    expect(addressSchema.safeParse({ ...testAddress, phone: "12345" }).success).toBe(false);
  });
  it("rejects mismatched division and district and arbitrary client totals", () => {
    expect(addressSchema.safeParse({ ...testAddress, district: "Chattogram" }).success).toBe(false);
    const request = { source: { intent: "cart" }, address: testAddress, speed: "standard", payment: "cod" };
    expect(checkoutRequestSchema.safeParse(request).success).toBe(true);
    expect(checkoutRequestSchema.safeParse({ ...request, totalPoisha: 1 }).success).toBe(false);
    expect(quoteLifetimeMs).toBe(600_000);
    expect(holdLifetimeMs).toBe(900_000);
  });
});

import { describe, expect, it } from "vitest";
import { canReturn, canReview, parcelActionSchema, transitions, manualCourier } from "../packages/rish/src/fulfillment/contracts";
import { fulfillmentCopy } from "../packages/rish/src/fulfillment/copy";

describe("parcel fulfillment policy", () => {
  it("allows cancellations before handoff only", () => {
    expect(transitions.cancel?.from).toEqual(["awaiting_confirmation", "confirmed", "packed"]);
    expect(transitions.ship?.from).toEqual(["packed"]);
  });
  it("checks the full seven-day window using server timestamps", () => {
    const deliveredAt = new Date("2026-12-10T00:00:00Z");
    const parcel = { fulfillmentState: "delivered" as const, deliveredAt, returnWindowDays: 7 };
    expect(canReturn(parcel, new Date("2026-12-17T00:00:00Z"))).toBe(true);
    expect(canReturn(parcel, new Date("2026-12-17T00:00:00.001Z"))).toBe(false);
    expect(canReturn(parcel, new Date("2026-12-09T23:59:59Z"))).toBe(false);
    expect(canReturn({ ...parcel, fulfillmentState: "shipped" })).toBe(false);
    expect(canReview(parcel)).toBe(true);
    expect(canReview({ ...parcel, fulfillmentState: "cancelled" })).toBe(false);
  });
  it("validates the manual courier and disallows unsafe tracking links", async () => {
    const tracking = { courier: "Designated courier", number: "FIXTURE-1", url: "https://tracking.example.invalid/1" };
    expect(await manualCourier.tracking(tracking)).toEqual({ ...tracking, adapter: "manual" });
    expect(parcelActionSchema.safeParse({ action: "ship", tracking: { ...tracking, url: "javascript:alert(1)" } }).success).toBe(false);
    expect(parcelActionSchema.safeParse({ action: "ship", tracking: { ...tracking, url: "https://user:password@example.invalid/" } }).success).toBe(false);
  });
  it("has both notification languages for each transition", () => {
    for (const transition of Object.values(transitions)) {
      for (const locale of ["en", "bn"] as const) {
        const c = fulfillmentCopy[locale];
        expect(c.notification("Fixture", c.statuses[transition.to])).toContain(c.statuses[transition.to].toLowerCase());
      }
    }
  });
});

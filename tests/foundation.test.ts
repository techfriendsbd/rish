import { describe, expect, it } from "vitest";
import { formatDate, formatNumber, formatTaka } from "../packages/rish/src/i18n";
import { preferenceChoiceSchema, resolvePreferences } from "../packages/rish/src/preferences";

describe("preferences", () => {
  it("uses configured first-visit choices", () => {
    expect(resolvePreferences({}, { locale: "bn", theme: "night" })).toEqual({ locale: "bn", theme: "night" });
  });

  it("keeps a valid choice independently of an invalid cookie or default", () => {
    expect(resolvePreferences({ locale: "bn", theme: "bad" }, { locale: "en", theme: "bad" }))
      .toEqual({ locale: "bn", theme: "day" });
    expect(resolvePreferences({ locale: "bad", theme: "night" }, { locale: "en", theme: "day" }))
      .toEqual({ locale: "en", theme: "night" });
    expect(preferenceChoiceSchema.safeParse("dark").success).toBe(false);
  });
});

describe("Bangladesh formats", () => {
  it("uses lakh grouping and Bangla digits", () => {
    expect(formatNumber(123456, "en")).toBe("1,23,456");
    expect(formatNumber(123456, "bn")).toBe("১,২৩,৪৫৬");
    expect(formatTaka(12345675, "en")).toBe("৳1,23,456.75");
    expect(formatTaka(12345675, "bn")).toBe("১,২৩,৪৫৬.৭৫৳");
  });

  it("keeps fractional poisha precision and signs", () => {
    expect(formatTaka(6000, "en")).toBe("৳60");
    expect(formatTaka(-1, "en")).toBe("-৳0.01");
    expect(formatTaka(Number.MAX_SAFE_INTEGER, "en")).toBe("৳9,00,71,99,25,47,409.91");
    expect(() => formatTaka(1.1, "en")).toThrow(RangeError);
  });

  it("uses the Dhaka date for both languages", () => {
    const beforeMidnightUtc = new Date("2026-12-18T18:30:00Z");
    expect(formatDate(beforeMidnightUtc, "en")).toBe("19 Dec 2026");
    expect(formatDate(beforeMidnightUtc, "bn")).toContain("১৯");
    expect(formatDate(beforeMidnightUtc, "bn")).toContain("২০২৬");
  });
});

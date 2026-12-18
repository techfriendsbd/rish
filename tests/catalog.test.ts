import { describe, expect, it } from "vitest";
import { invalidSpecs, moderationAllowed, templateSchema } from "../packages/rish/src/catalog/contracts";
import type { SpecField } from "../packages/db/src/catalog-schema";

const field: SpecField = { key: "capacity", label: { en: "Capacity", bn: "ধারণক্ষমতা" }, group: { en: "Details", bn: "বিবরণ" },
  type: "number", unit: "L", required: true, keySpec: true, help: { en: "", bn: "" }, options: [], synonyms: ["volume"] };
const template = { fields: [field], rules: [], synonyms: [] };

describe("category specification contracts", () => {
  it("validates types, required fields, unknown fields and partial brand verification", () => {
    expect(invalidSpecs(template, { capacity: 0 })).toEqual([]);
    expect(invalidSpecs(template, { capacity: "0", unknown: true })).toEqual(["capacity", "unknown"]);
    expect(invalidSpecs(template, {})).toEqual(["capacity"]);
    expect(invalidSpecs(template, {}, false)).toEqual([]);
  });
  it("rejects duplicate fields and rules with mismatched types", () => {
    expect(templateSchema.safeParse(template).success).toBe(true);
    expect(templateSchema.safeParse({ ...template, fields: [field, field] }).success).toBe(false);
    expect(templateSchema.safeParse({ ...template, rules: [{ field: "capacity", context: "power", value: "wrong", label: field.label }] }).success).toBe(false);
    expect(templateSchema.safeParse({ ...template, rules: [{ field: "capacity", context: "power", value: 12, label: field.label }] }).success).toBe(true);
  });
  it("allows decisions only from relevant listing states", () => {
    expect(moderationAllowed("pending", "approved")).toBe(true);
    expect(moderationAllowed("approved", "approved")).toBe(false);
    expect(moderationAllowed("declined", "approved")).toBe(false);
    expect(moderationAllowed("approved", "unpublished")).toBe(true);
    expect(moderationAllowed("unpublished", "approved")).toBe(true);
  });
});

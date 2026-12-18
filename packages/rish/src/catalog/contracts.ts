import { z } from "zod";
import type { SpecField, SpecTemplate, SpecValues, SpecValue } from "@rish/db/catalog-schema";

const id = z.uuid();
const label = z.string().trim().min(1).max(160);
const localized = z.object({ en: label, bn: label }).strict();
const help = z.object({ en: z.string().max(300), bn: z.string().max(300) }).strict();
const key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).refine(value => !["constructor", "prototype"].includes(value));
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const synonyms = z.array(label).max(20);
const specValue = z.union([z.string().trim().min(1).max(500), z.number().finite(), z.boolean()]);
export const specValuesSchema = z.record(key, specValue);
const reason = z.string().trim().min(1).max(1000);
export const emptyTemplate: SpecTemplate = { fields: [], rules: [], synonyms: [] };

export function validSpec(field: SpecField, value: SpecValue) {
  switch (field.type) {
    case "text": return typeof value === "string";
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "boolean": return typeof value === "boolean";
    case "choice": return typeof value === "string" && field.options.includes(value);
  }
}

export function invalidSpecs(template: SpecTemplate, values: SpecValues, requireAll = true) {
  const fields = new Map(template.fields.map(field => [field.key, field]));
  const invalid = Object.entries(values).filter(([name, value]) => !fields.has(name) || !validSpec(fields.get(name)!, value)).map(([name]) => name);
  if (requireAll) invalid.push(...template.fields.filter(field => field.required && !Object.hasOwn(values, field.key)).map(field => field.key));
  return invalid;
}

export const templateSchema = z.object({
  fields: z.array(z.object({
    key, label: localized, group: localized, type: z.enum(["text", "number", "boolean", "choice"]),
    unit: z.string().max(30), required: z.boolean(), keySpec: z.boolean(), help,
    synonyms, options: z.array(label).max(30)
  }).strict()).max(40),
  rules: z.array(z.object({
    field: key, context: z.enum(["search", "filter", "serviceArea", "power", "savedSize"]),
    value: specValue, label: localized
  }).strict()).max(30),
  synonyms
}).strict().superRefine((template, ctx) => {
  const fields = new Map(template.fields.map(field => [field.key, field]));
  if (fields.size !== template.fields.length || template.fields.filter(field => field.keySpec).length > 4) ctx.addIssue({ code: "custom", message: "fields" });
  for (const field of template.fields) {
    if ((field.type === "choice") !== Boolean(field.options.length) || new Set(field.options).size !== field.options.length ||
      (field.unit && field.type !== "number")) ctx.addIssue({ code: "custom", message: field.key });
  }
  for (const rule of template.rules) {
    const field = fields.get(rule.field);
    if (!field || !validSpec(field, rule.value)) ctx.addIssue({ code: "custom", message: rule.field });
  }
});

const offerFields = {
  sku: label, pricePoisha: z.number().int().positive().max(2_147_483_647),
  quantity: z.number().int().min(0).max(2_147_483_647),
  vendorSpecs: specValuesSchema
};
export const offerWriteSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), categoryId: id, brandId: id.nullable(), productName: label, variantName: label, ...offerFields }).strict(),
  z.object({ action: z.literal("variant"), productId: id, variantName: label, ...offerFields }).strict(),
  z.object({ action: z.literal("attach"), variantId: id, ...offerFields }).strict(),
  z.object({ action: z.literal("edit"), offerId: id, revision: z.number().int().positive(), ...offerFields }).strict()
]);
export type OfferWrite = z.infer<typeof offerWriteSchema>;

export const staffWriteSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("category"), id: id.optional(), revision: z.number().int().positive().optional(), parentId: id.nullable(), name: localized, slug, template: templateSchema }).strict(),
  z.object({ action: z.literal("brand"), id: id.optional(), name: label, slug }).strict(),
  z.object({ action: z.literal("verify"), variantId: id, values: specValuesSchema, source: reason }).strict(),
  z.object({ action: z.literal("moderate"), offerId: id, revision: z.number().int().positive(), status: z.enum(["approved", "declined", "unpublished"]), reason }).strict(),
  z.object({ action: z.literal("report"), reportId: id, status: z.enum(["resolved", "dismissed"]), reason }).strict(),
  z.object({ action: z.literal("suspend"), shopId: id, suspended: z.boolean(), reason }).strict()
]);
export type StaffWrite = z.infer<typeof staffWriteSchema>;
export const reportSchema = z.object({ offerId: id, field: z.union([key, z.literal("listing")]), source: z.enum(["brand", "vendor", "listing"]), reason }).strict();

export function moderationAllowed(from: string, to: string) {
  return (from === "pending" && ["approved", "declined"].includes(to)) ||
    (from === "approved" && to === "unpublished") ||
    (from === "unpublished" && to === "approved");
}

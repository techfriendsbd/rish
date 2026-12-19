import type { SpecField, SpecTemplate, SpecValue, SpecValues } from "@rish/db/catalog-schema";
import type { BuyNowIntent } from "./detail-contracts";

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

export function buyNowHref(intent: BuyNowIntent) {
  return "/checkout?" + new URLSearchParams({ intent: "buy-now", ...Object.fromEntries(
    Object.entries(intent).map(([key, value]) => [key, String(value)])) });
}

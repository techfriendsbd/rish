import { z } from "zod";

export const sorts = ["relevance", "price-asc", "price-desc", "rating", "newest"] as const;
export const deliveryFilters = ["standard", "express", "free"] as const;
export const starFilters = ["3", "4", "5"] as const;
export const pageSize = 12;
export const maxQueryLength = 120;

const slug = z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const queryFields = {
  q: z.string().trim().max(maxQueryLength),
  category: slug,
  brand: slug,
  min: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  max: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
  rating: z.enum(starFilters),
  verified: z.literal("1"),
  official: z.literal("1"),
  delivery: z.enum(deliveryFilters),
  cod: z.literal("1"),
  shipFrom: slug,
  area: slug,
  sort: z.enum(sorts),
  page: z.string().regex(/^[1-9]\d{0,5}$/),
  from: z.string().regex(/^[1-9]\d{0,5}$/)
};
export type SearchQuery = Partial<{ [K in keyof typeof queryFields]: z.infer<typeof queryFields[K]> }>;
export type PageQuery = Record<string, string | string[] | undefined>;
export const filterKeys = ["category", "brand", "min", "max", "rating", "verified", "official", "delivery", "cod", "shipFrom"] as const;
export type FilterKey = typeof filterKeys[number];

const digits = "০১২৩৪৫৬৭৮৯";

export function readQuery(raw: PageQuery | URLSearchParams): SearchQuery {
  const query: SearchQuery = {};
  for (const key of Object.keys(queryFields) as (keyof typeof queryFields)[]) {
    let value = raw instanceof URLSearchParams ? raw.get(key) : raw[key];
    if (typeof value !== "string") continue;
    if (key === "min" || key === "max") value = value.trim().replace(/[০-৯]/g, digit => String(digits.indexOf(digit)));
    if (key === "q") value = value.trim().slice(0, maxQueryLength);
    const parsed = queryFields[key].safeParse(value);
    if (parsed.success && parsed.data) Object.assign(query, { [key]: parsed.data });
  }
  return query;
}

export function searchHref(path: string, query: SearchQuery = {}) {
  const params = new URLSearchParams();
  for (const key of Object.keys(queryFields) as (keyof SearchQuery)[]) {
    const value = query[key];
    if (value) params.set(key, value);
  }
  return params.size ? `${path}?${params}` : path;
}

export function poisha(amount?: string) {
  if (!amount) return undefined;
  const [whole, fraction = ""] = amount.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

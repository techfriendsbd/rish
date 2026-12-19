export const sorts = ["relevance", "price-asc", "price-desc", "rating", "newest"] as const;
export const maxQueryLength = 120;
export function normalizedSearchTerm(value: string | null) {
  return (value ?? "").trim().slice(0, maxQueryLength);
}

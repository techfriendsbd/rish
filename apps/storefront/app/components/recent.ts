import { uuidSchema } from "@rish/core/vendor/http";

export const recentCookie = "rish_recent_products";
export const recentMaxAge = 60 * 60 * 24 * 30;

export function readRecent(value?: string) {
  return [...new Set((value ?? "").slice(0, 384).split(".").filter(id => uuidSchema.safeParse(id).success))].slice(0, 10);
}

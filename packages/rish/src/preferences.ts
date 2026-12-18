import { z } from "zod";
import { localeSchema } from "./i18n";

export const themeSchema = z.enum(["day", "night"]);
export type Theme = z.infer<typeof themeSchema>;

export const preferenceCookies = {
  locale: "rish_locale",
  theme: "rish_theme"
} as const;

export const preferenceChoiceSchema = z.enum(["en", "bn", "day", "night"]);

export function resolvePreferences(
  saved: { locale?: string; theme?: string },
  defaults: { locale?: string; theme?: string }
) {
  return {
    locale: localeSchema.safeParse(saved.locale).data
      ?? localeSchema.safeParse(defaults.locale).data ?? "en",
    theme: themeSchema.safeParse(saved.theme).data
      ?? themeSchema.safeParse(defaults.theme).data ?? "day"
  };
}

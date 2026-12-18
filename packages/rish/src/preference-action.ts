"use server";

import { cookies } from "next/headers";
import { localeSchema } from "./i18n";
import { preferenceChoiceSchema, preferenceCookies } from "./preferences";

export async function setPreference(
  _previous: "ready" | "error",
  formData: FormData
): Promise<"ready" | "error"> {
  const choice = preferenceChoiceSchema.safeParse(formData.get("preference"));
  if (!choice.success) return "error";

  const store = await cookies();
  const name = localeSchema.safeParse(choice.data).success ? "locale" : "theme";
  store.set(preferenceCookies[name], choice.data, {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365
  });
  return "ready";
}

import { cookies } from "next/headers";
import { preferenceCookies, resolvePreferences } from "./preferences";

export async function getPreferences() {
  const store = await cookies();
  return resolvePreferences({
    locale: store.get(preferenceCookies.locale)?.value,
    theme: store.get(preferenceCookies.theme)?.value
  }, {
    locale: process.env.RISH_DEFAULT_LOCALE,
    theme: process.env.RISH_DEFAULT_THEME
  });
}

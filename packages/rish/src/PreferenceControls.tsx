"use client";

import { Moon, Sun } from "lucide-react";
import { useActionState } from "react";
import { catalogs, languageNames, type Locale } from "./i18n";
import { setPreference } from "./preference-action";
import type { Theme } from "./preferences";

export function PreferenceControls({ locale, theme }: { locale: Locale; theme: Theme }) {
  const copy = catalogs[locale];
  const [result, action, pending] = useActionState(setPreference, "ready");
  const nextLocale = locale === "en" ? "bn" : "en";
  const nextTheme = theme === "day" ? "night" : "day";
  const themeLabel = copy.switchTheme[nextTheme];

  return (
    <>
      <form
        action={action}
        className="preferences"
        aria-busy={pending}
        onSubmit={event => { if (pending) event.preventDefault(); }}
      >
        <button
          className="preference-button preference-language"
          type="submit"
          name="preference"
          value={nextLocale}
          title={copy.switchLanguage}
          aria-disabled={pending}
        >
          <span lang={nextLocale}>{nextLocale === "bn" ? languageNames.bn : "EN"}</span>
        </button>
        <button
          className="preference-button"
          type="submit"
          name="preference"
          value={nextTheme}
          aria-label={themeLabel}
          title={themeLabel}
          aria-disabled={pending}
        >
          {nextTheme === "night" ? <Moon size={18} aria-hidden /> : <Sun size={19} aria-hidden />}
        </button>
      </form>
      <p className={result === "error" && !pending ? "preference-error" : "visually-hidden"} role="status">
        {pending ? copy.saving : result === "error" ? copy.saveError : ""}
      </p>
    </>
  );
}

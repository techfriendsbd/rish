"use client";

import { useActionState } from "react";
import { catalogs, languageNames, type Locale } from "./i18n";
import { setPreference } from "./preference-action";
import type { Theme } from "./preferences";

export function PreferenceControls({ locale, theme }: { locale: Locale; theme: Theme }) {
  const copy = catalogs[locale];
  const [result, action, pending] = useActionState(setPreference, "ready");
  const languages = ["en", "bn"] as const;
  const themes = ["day", "night"] as const;

  return (
    <div className="preferences">
      <form
        action={action}
        className="preference-form"
        onSubmit={event => { if (pending) event.preventDefault(); }}
      >
        <fieldset className="preference-group" aria-busy={pending}>
          <legend>{copy.language}</legend>
          <div className="preference-options">
            {languages.map(option => (
              <button key={option} type="submit" name="preference" value={option} lang={option}
                aria-pressed={locale === option} aria-disabled={pending}>
                {languageNames[option]}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="preference-group" aria-busy={pending}>
          <legend>{copy.theme}</legend>
          <div className="preference-options">
            {themes.map(option => (
              <button key={option} type="submit" name="preference" value={option}
                aria-pressed={theme === option} aria-disabled={pending}>
                {copy[option]}
              </button>
            ))}
          </div>
        </fieldset>
      </form>
      <p className={result === "error" && !pending ? "preference-error" : "visually-hidden"} role="status">
        {pending ? copy.saving : result === "error" ? copy.saveError : ""}
      </p>
    </div>
  );
}

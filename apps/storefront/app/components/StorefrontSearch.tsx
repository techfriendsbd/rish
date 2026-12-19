"use client";

import { traceJourney } from "./journey";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useState } from "react";
import type { Locale } from "@rish/core/i18n";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { maxQueryLength, normalizedSearchTerm } from "@rish/core/storefront/query-text";

type Suggestion = { label: string; href: string };

export function StorefrontSearch({ locale }: { locale: Locale }) {
  const path = usePathname();
  const query = useSearchParams();
  const value = path === "/search" || path === "/catalog" ? normalizedSearchTerm(query.get("q")) : "";
  return <SearchField key={`${path}:${value}`} locale={locale} initial={value} />;
}

export function SearchField({ locale, initial = "", autocomplete = true }: { locale: Locale; initial?: string; autocomplete?: boolean }) {
  const copy = storefrontCopy[locale];
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [lookup, setLookup] = useState<{ query: string; suggestions: Suggestion[]; failed: boolean }>();
  const term = value.trim();
  const options = lookup?.query === term ? lookup.suggestions : [];
  const expanded = open && options.length > 0;

  useEffect(() => {
    if (!autocomplete || !open || term.length < 2) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: term, locale });
        const res = await fetch(`/api/search/suggestions?${params}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Suggestion request failed");
        const suggestions: Suggestion[] = await res.json();
        setLookup({ query: term, suggestions, failed: false });
      } catch {
        if (!controller.signal.aborted) setLookup({ query: term, suggestions: [], failed: true });
      }
    }, 180);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [autocomplete, locale, open, term]);

  function choose(option: Suggestion) {
    traceJourney("search");
    setOpen(false);
    setValue(option.label);
    router.push(option.href);
  }

  return <form action="/search" className="store-search" role="search" aria-label={copy.searchLabel}
    onSubmit={event => {
      if (expanded && options[active]) {
        event.preventDefault();
        choose(options[active]);
      } else setOpen(false);
    }}>
    <label className="visually-hidden" htmlFor={id}>{copy.searchLabel}</label>
    <input id={id} name="q" type="search" placeholder={copy.placeholder} autoComplete="off" enterKeyHint="search"
      maxLength={maxQueryLength} value={value}
      role={autocomplete ? "combobox" : undefined} aria-autocomplete={autocomplete ? "list" : undefined}
      aria-expanded={autocomplete ? expanded : undefined} aria-controls={autocomplete ? `${id}-options` : undefined}
      aria-activedescendant={expanded && options[active] ? `${id}-option-${active}` : undefined}
      onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }}
      onChange={event => { setValue(event.target.value); setOpen(true); setActive(-1); }}
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(false);
          setActive(-1);
        }
        if (options.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          const next = event.key === "ArrowDown" ? (active + 1) % options.length :
            active <= 0 ? options.length - 1 : active - 1;
          setOpen(true);
          setActive(next);
        }
      }} />
    <button type="submit" aria-label={copy.search}><Search size={20} aria-hidden /></button>
    {autocomplete && <ul className="store-suggestions" id={`${id}-options`} role="listbox" aria-label={copy.searchLabel} hidden={!expanded}>
      {options.map((option, index) => <li id={`${id}-option-${index}`} key={option.href} role="option" aria-selected={index === active}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>{option.label}</li>)}
    </ul>}
    {open && lookup?.query === term && lookup.failed && <p className="store-suggestion-error" role="status">{copy.suggestionError}</p>}
  </form>;
}

"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
import type { Locale } from "@rish/core/i18n";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { sorts } from "@rish/core/storefront/query-text";
import type { SearchQuery } from "@rish/core/storefront/query";

export function FilterDialog({ locale, count, children }: { locale: Locale; count: string; children: ReactNode }) {
  const copy = storefrontCopy[locale];
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  return <div className="store-mobile-filters">
    <button type="button" className="store-secondary" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <SlidersHorizontal size={17} aria-hidden />{copy.filters}{count && ` (${count})`}
    </button>
    <dialog ref={dialog} aria-labelledby={id} className="store-filter-dialog">
      <div className="store-filter-dialog-header">
        <h2 id={id}>{copy.filters}</h2>
        <button type="button" className="store-icon-link" aria-label={copy.closeFilters} onClick={() => dialog.current?.close()}>
          <X size={22} aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  </div>;
}

export function SortControl({ locale, path, query }: { locale: Locale; path: string; query: SearchQuery }) {
  const copy = storefrontCopy[locale];
  return <form action={path} className="store-sort">
    {Object.entries(query).filter(([key]) => !["sort", "page", "from"].includes(key)).map(([key, value]) =>
      <input key={key} type="hidden" name={key} value={value} />)}
    <label>{copy.sort}
      <select name="sort" defaultValue={query.sort ?? "relevance"} onChange={event => event.currentTarget.form?.requestSubmit()}>
        {sorts.map(sort => <option key={sort} value={sort}>{copy.sorts[sort]}</option>)}
      </select>
    </label>
    <noscript><button className="store-secondary" type="submit">{copy.sort}</button></noscript>
  </form>;
}

"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { catalogCopy } from "@rish/core/catalog/copy";
import { displaySpec } from "@rish/core/catalog/ui";
import { formatNumber, type Locale } from "@rish/core/i18n";
import { contextLabels, effectiveSpecs, normalizeSpecText, specMatches, type EffectiveSpec } from "@rish/core/storefront/detail-presentation";
import type { DetailOffer } from "@rish/core/storefront/detail";
import { detailCopy } from "./detail-copy";
import { ReportForm } from "./ReportForm";

function Highlight({ text, query }: { text: string; query: string }) {
  const terms = normalizeSpecText(query).split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!terms.length) return text;
  // Compare normalized substrings while preserving the original localized text.
  const parts = text.split(/([\p{L}\p{M}\p{N}]+)/u);
  return <>{parts.map((part, index) => {
    const term = terms.find(term => normalizeSpecText(part).includes(term));
    if (!term) return part;
    const start = normalizeSpecText(part).indexOf(term);
    return <span key={index}>{part.slice(0, start)}<mark>{part.slice(start, start + term.length)}</mark>{part.slice(start + term.length)}</span>;
  })}</>;
}

export function ProductSpecifications({ row, locale, areaNames, initialSearch }: {
  row: DetailOffer; locale: Locale; areaNames: string[]; initialSearch: string;
}) {
  const c = detailCopy[locale], catalog = catalogCopy[locale];
  const specs = effectiveSpecs(row.category.template, row.variant.brandSpecs, row.offer.vendorSpecs);
  const [query, setQuery] = useState("");
  const [keyOnly, setKeyOnly] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const searching = !!query.trim();
  const value = (spec: EffectiveSpec) => [displaySpec(spec.value, locale), spec.field.unit].filter(Boolean).join(" ");
  const groups = new Map<string, { label: string; specs: EffectiveSpec[] }>();
  for (const spec of specs) {
    const groupKey = JSON.stringify(spec.field.group);
    const group = groups.get(groupKey);
    if (group) group.specs.push(spec);
    else groups.set(groupKey, { label: spec.field.group[locale], specs: [spec] });
  }
  const filtered = (spec: EffectiveSpec) => (!keyOnly || spec.field.keySpec) && specMatches(spec, query, value(spec));
  const keys = specs.filter(spec => spec.field.keySpec).slice(0, 4);
  const totalMatches = specs.filter(filtered).length;
  return <section className="detail-section detail-specs" aria-labelledby="spec-title">
    <h2 id="spec-title">{catalog.specs}</h2>
    {!specs.length ? <p className="detail-muted">{c.noSpecs}</p> : <>
      {keys.length > 0 && <div className="detail-key-specs">
        <h3>{c.keySpecs}</h3>
        <dl>{keys.map(spec => <div key={spec.field.key}>
          <dt>{spec.field.label[locale]}</dt><dd>{value(spec)}
          <small>{spec.source === "brand" ? catalog.brandVerified : catalog.vendorListed}</small></dd>
        </div>)}</dl>
      </div>}
      <div className="detail-spec-controls">
        <label className="detail-search"><span>{c.searchSpecs}</span>
          <span className="detail-search-box"><Search size={18} aria-hidden /><input type="search" value={query}
            placeholder={c.searchPlaceholder} maxLength={120} onChange={event => setQuery(event.target.value)} /></span>
        </label>
        {searching && <button type="button" className="store-secondary" onClick={() => setQuery("")}>{c.clear}</button>}
        <label className="detail-checkbox"><input type="checkbox" checked={keyOnly} onChange={event => setKeyOnly(event.target.checked)} />{c.keyOnly}</label>
      </div>
      <p className="detail-muted" role="status">{formatNumber(totalMatches, locale)} {totalMatches === 1 ? c.match : c.matches}</p>
      {totalMatches === 0 && <p>{c.noMatches}</p>}
      {Array.from(groups, ([groupKey, group], index) => {
        const matches = group.specs.filter(filtered);
        if (!matches.length) return null;
        const open = searching || keyOnly || (expanded[groupKey] ?? index === 0);
        return <section className="detail-spec-group" key={groupKey}>
          <h3><button type="button" aria-expanded={open} aria-controls={`spec-group-${index}`}
            onClick={() => { if (!searching && !keyOnly) setExpanded(current => ({ ...current, [groupKey]: !open })); }}
            aria-disabled={searching || keyOnly || undefined}>
            <span><Highlight text={group.label} query={query} /></span><span className="detail-muted">{formatNumber(matches.length, locale)}{(searching || keyOnly) && "/" + formatNumber(group.specs.length, locale)}
              <span aria-hidden="true"> {open ? "−" : "+"}</span></span>
          </button></h3>
          <dl id={`spec-group-${index}`} hidden={!open}>{matches.map(spec => {
            const { field, source } = spec;
            const synonyms = field.synonyms.filter(word => searching && normalizeSpecText(query).split(/\s+/).some(term => normalizeSpecText(word).includes(term)));
            const badges = contextLabels(spec, row.category.template, { search: query || initialSearch, keyOnly, areaNames }, value(spec));
            return <div key={field.key} className="detail-spec-row">
              <dt><Highlight text={field.label[locale]} query={query} />
                {field.help[locale] && <small className="detail-muted"><Highlight text={field.help[locale]} query={query} /></small>}
                {synonyms.length > 0 && <small>{c.synonym} · <Highlight text={synonyms.join(", ")} query={query} /></small>}
              </dt>
              <dd><span><Highlight text={value(spec)} query={query} /></span>
                <small className="detail-muted">{source === "brand" ? catalog.brandVerified : catalog.vendorListed}
                  {source === "brand" && row.variant.verificationSource && <> · {row.variant.verificationSource}</>}</small>
                {badges.map((label, i) => <span className="detail-context" key={i}>{label[locale]}</span>)}
              </dd>
            </div>;
          })}</dl>
        </section>;
      })}
    </>}
    <details className="detail-report"><summary>{catalog.report}</summary>
      <ReportForm locale={locale} row={row} key={row.offer.id} />
    </details>
  </section>;
}

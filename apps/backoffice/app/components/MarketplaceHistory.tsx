import { formatDate, type Locale } from "@rish/core/i18n";
import { marketplaceCopy } from "./MarketplaceCopy";

export function MarketplaceHistory({ locale, entries }: { locale: Locale; entries: { id: string; actor: string | null; at: Date; reason?: string; before: unknown; after: unknown }[] }) {
  const c = marketplaceCopy[locale];
  return <section className="market-section"><h2>{c.history}</h2>{!entries.length && <p>{c.noHistory}</p>}
    <ol className="market-history">{entries.map(entry => <li key={entry.id}>
      <div className="market-row-heading"><time>{formatDate(entry.at, locale, { dateStyle: "medium", timeStyle: "short" })}</time><bdi>{entry.actor}</bdi></div>
      {entry.reason && <p>{entry.reason}</p>}
      <details><summary>{c.before} / {c.after}</summary><div className="market-grid"><div><h3>{c.before}</h3><pre>{JSON.stringify(entry.before, null, 2)}</pre></div><div><h3>{c.after}</h3><pre>{JSON.stringify(entry.after, null, 2)}</pre></div></div></details>
    </li>)}</ol>
  </section>;
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDate, type Locale } from "@rish/core/i18n";
import type { CampaignChange } from "@rish/core/marketplace/contracts";
import { marketplaceCopy } from "./MarketplaceCopy";
import { MarketplaceForm } from "./MarketplaceForm";

type Campaign = Omit<CampaignChange, "reason" | "startsAt" | "endsAt"> & { startsAt: Date; endsAt: Date };
const dhakaInput = (value: Date) => new Date(value.getTime() + 6 * 3600_000).toISOString().slice(0, 19);
export function CampaignEditor({ initial, products, locale, editable }: { initial: Campaign | null; products: { id: string; name: string }[]; locale: Locale; editable: boolean }) {
  const c = marketplaceCopy[locale], router = useRouter();
  const [record, setRecord] = useState(() => ({
    kind: initial?.kind ?? "hero" as const, title: initial?.title ?? { en: "", bn: "" }, description: initial?.description ?? { en: "", bn: "" },
    startsAt: initial ? dhakaInput(initial.startsAt) : "", endsAt: initial ? dhakaInput(initial.endsAt) : "",
    published: initial?.published ?? false, fixture: initial?.fixture ?? true, productIds: initial?.productIds ?? []
  }));
  const [product, setProduct] = useState("");
  const start = new Date(record.startsAt + "+06:00"), end = new Date(record.endsAt + "+06:00");
  return <div className="market-campaign-layout"><section><h2>{initial ? c.editCampaign : c.newCampaign}</h2>
    <MarketplaceForm endpoint="campaigns" locale={locale} editable={editable} payload={() => ({ ...record,
      id: initial?.id, revision: initial?.revision, startsAt: start.toISOString(), endsAt: end.toISOString() })} onSaved={data => router.replace(`/backoffice/campaigns?id=${data.id}`)}>
      <label>{c.kind}<select value={record.kind} onChange={e => setRecord({ ...record, kind: e.target.value as CampaignChange["kind"] })}><option value="hero">{c.hero}</option><option value="flash">{c.flash}</option></select></label>
      {(["en", "bn"] as const).map(language => <section key={language} className="market-section">
        <label>{language === "en" ? c.titleEn : c.titleBn}<input lang={language} required maxLength={120} value={record.title[language]} onChange={e => setRecord({ ...record, title: { ...record.title, [language]: e.target.value } })} /></label>
        <label>{language === "en" ? c.descriptionEn : c.descriptionBn}<textarea lang={language} required rows={3} maxLength={500} value={record.description[language]} onChange={e => setRecord({ ...record, description: { ...record.description, [language]: e.target.value } })} /></label>
      </section>)}
      <div className="market-grid"><label>{c.start}<input type="datetime-local" step={1} required value={record.startsAt} onChange={e => setRecord({ ...record, startsAt: e.target.value })} /></label>
        <label>{c.end}<input type="datetime-local" step={1} required value={record.endsAt} onChange={e => setRecord({ ...record, endsAt: e.target.value })} /></label></div>
      <label className="market-check"><input type="checkbox" checked={record.published} onChange={e => setRecord({ ...record, published: e.target.checked })} />{c.published}</label>
      <label className="market-check"><input type="checkbox" checked={record.fixture} onChange={e => setRecord({ ...record, fixture: e.target.checked })} />{c.fixture}</label><p className="bo-muted">{c.confirmContent}</p>
      <section className="market-section"><h3>{c.products}</h3><ol className="market-products">{record.productIds.map(id => <li key={id}><span>{products.find(p => p.id === id)?.name ?? id}</span><button className="bo-button bo-button-secondary" type="button" onClick={() => setRecord({ ...record, productIds: record.productIds.filter(p => p !== id) })}>{c.remove}</button></li>)}</ol>
        {editable && <div className="market-add"><label>{c.products}<select value={product} onChange={e => setProduct(e.target.value)}><option value="">—</option>{products.filter(p => !record.productIds.includes(p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button type="button" className="bo-button bo-button-secondary" disabled={!product || record.productIds.length >= 24} onClick={() => { setRecord({ ...record, productIds: [...record.productIds, product] }); setProduct(""); }}>{c.addProduct}</button></div>}
      </section>
    </MarketplaceForm></section>
    <aside className="market-preview"><h2>{c.preview}</h2><div className="market-preview-content">
      <p className="bo-muted">{c[record.kind]} · {record.fixture ? c.fixture : record.published ? c.published : c.draft}</p>
      <h3>{record.title[locale] || (locale === "en" ? c.titleEn : c.titleBn)}</h3><p>{record.description[locale]}</p>
      {Number.isFinite(end.getTime()) && <p>{c.end} · {formatDate(end, locale, { dateStyle: "medium", timeStyle: "short" })}</p>}
      {record.productIds.length > 0 ? <ul>{record.productIds.map(id => <li key={id}>{products.find(p => p.id === id)?.name ?? id}</li>)}</ul> : <p className="bo-muted">{c.noProducts}</p>}
    </div></aside>
  </div>;
}

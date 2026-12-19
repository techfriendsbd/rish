"use client";

import { useState } from "react";
import { districtId, divisions } from "@rish/core/checkout/geography";
import type { Locale } from "@rish/core/i18n";
import type { MarketplacePolicy } from "@rish/core/marketplace/contracts";
import { marketplaceCopy } from "./MarketplaceCopy";
import { MarketplaceForm, NumberField } from "./MarketplaceForm";

type Pricing = MarketplacePolicy["pricing"];
type Finance = MarketplacePolicy["finance"];
type Choice = { id: string; name: string };
type Area = Pricing["areas"][string];
const districts = divisions.flatMap(d => d.districts.map(([en, bn]) => ({ id: districtId(en), label: { en, bn } })));
const moneyFields = [["standardFeePoisha", "standardFee"], ["freeStandardFromPoisha", "threshold"], ["expressSurchargePoisha", "expressFee"],
  ["codFeePoisha", "codFee"], ["codMinPoisha", "codMin"], ["codMaxPoisha", "codMax"]] as const;

function AddChoice({ choices, label, actionLabel, add }: { choices: Choice[]; label: string; actionLabel: string; add: (id: string) => void }) {
  const [selected, setSelected] = useState("");
  const value = choices.some(c => c.id === selected) ? selected : "";
  return <div className="market-add"><label>{label}<select value={value} onChange={e => setSelected(e.target.value)}>
    <option value="">—</option>{choices.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <button type="button" className="bo-button bo-button-secondary" disabled={!value} onClick={() => { add(value); setSelected(""); }}>{actionLabel}</button></div>;
}

function AreaEditor({ locale, name, area, update, remove }: { locale: Locale; name: string; area: Area; update: (area: Area) => void; remove?: () => void }) {
  const c = marketplaceCopy[locale];
  return <section className="market-row"><div className="market-row-heading"><h3>{name}</h3>{remove && <button type="button" className="bo-button bo-button-secondary" onClick={remove} aria-label={`${c.remove} · ${name}`}>{c.remove}</button>}</div>
    <div className="market-grid">{(["standardDays", "expressDays"] as const).map(key => <fieldset key={key} className="market-subgroup"><legend>{c[key === "standardDays" ? "standard" : "express"]}</legend>
      <label className="market-check"><input type="checkbox" checked={area[key] !== null} onChange={e => update({ ...area, [key]: e.target.checked ? [1, 3] : null })} />{c.available}</label>
      {area[key] && <div className="market-grid market-two">{([0, 1] as const).map(i => <NumberField key={i} label={i === 0 ? c.minDays : c.maxDays} value={area[key]![i]} locale={locale} max={365}
        change={n => { const days: [number, number] = [...area[key]!]; days[i] = n; update({ ...area, [key]: days }); }} />)}</div>}
    </fieldset>)}</div>
    <label className="market-check"><input type="checkbox" checked={area.cod} onChange={e => update({ ...area, cod: e.target.checked })} />{c.cod}</label>
  </section>;
}

function DeliveryForm({ initial, version, locale, editable, shops }: { initial: Pricing; version: string | null; locale: Locale; editable: boolean; shops: Choice[] }) {
  const c = marketplaceCopy[locale], [pricing, setPricing] = useState(initial);
  function removeArea(id: string) {
    const areas = { ...pricing.areas }; delete areas[id];
    const shopCoverage = Object.fromEntries(Object.entries(pricing.shopCoverage).map(([shop, value]) => [shop, {
      standard: value.standard.filter(area => area !== id), express: value.express.filter(area => area !== id) }]));
    setPricing({ ...pricing, areas, shopCoverage });
  }
  function changeCoverage(shopId: string, value?: Pricing["shopCoverage"][string]) {
    const shopCoverage = { ...pricing.shopCoverage };
    if (value) shopCoverage[shopId] = value; else delete shopCoverage[shopId];
    setPricing({ ...pricing, shopCoverage });
  }
  const availableAreas = Object.entries(pricing.areas);
  return <MarketplaceForm locale={locale} endpoint="settings" editable={editable} payload={() => {
    const { vouchers, promotions, ...editablePricing } = pricing;
    void vouchers; void promotions;
    return { version, pricing: editablePricing };
  }}>
    <div className="market-grid">{moneyFields.map(([key, label]) => <NumberField key={key} label={c[label]} value={pricing[key]} locale={locale} money max={2_147_483_647} change={n => setPricing({ ...pricing, [key]: n })} />)}</div>
    <label className="market-check"><input type="checkbox" checked={pricing.enabledPayments.includes("cod")} onChange={e => setPricing({ ...pricing, enabledPayments: e.target.checked ? [...pricing.enabledPayments, "cod"] : pricing.enabledPayments.filter(p => p !== "cod") })} />{c.codEnabled}</label>
    <section className="market-section"><h2>{c.coverage}</h2><label>{c.defaultArea}<select value={pricing.defaultArea} onChange={e => setPricing({ ...pricing, defaultArea: e.target.value })}>
      {availableAreas.map(([id, area]) => <option key={id} value={id}>{area.label[locale]}</option>)}</select></label>
      {availableAreas.map(([id, area]) => <AreaEditor key={id} locale={locale} name={area.label[locale]} area={area} update={a => setPricing({ ...pricing, areas: { ...pricing.areas, [id]: a } })}
        remove={id !== pricing.defaultArea ? () => removeArea(id) : undefined} />)}
      {editable && <AddChoice label={c.district} actionLabel={c.addArea} choices={districts.filter(d => !Object.hasOwn(pricing.areas, d.id)).map(d => ({ id: d.id, name: d.label[locale] }))} add={id => {
        const district = districts.find(d => d.id === id)!;
        setPricing({ ...pricing, areas: { ...pricing.areas, [id]: { label: district.label, standardDays: [2, 3], expressDays: null, cod: false } } });
      }} />}
    </section>
    <section className="market-section"><h2>{c.shopCoverage}</h2><p>{c.coverageHelp}</p>
      {Object.entries(pricing.shopCoverage).map(([id, coverage]) => <section className="market-row" key={id}><div className="market-row-heading"><h3>{shops.find(s => s.id === id)?.name ?? id}</h3>
        <button type="button" className="bo-button bo-button-secondary" onClick={() => changeCoverage(id)}>{c.remove}</button></div>
        <div className="market-grid">{(["standard", "express"] as const).map(speed => <fieldset key={speed} className="market-subgroup"><legend>{c[speed]}</legend>
          {availableAreas.map(([area, info]) => <label className="market-check" key={area}><input type="checkbox" checked={coverage[speed].includes(area)} onChange={e => changeCoverage(id, { ...coverage, [speed]: e.target.checked ? [...coverage[speed], area] : coverage[speed].filter(a => a !== area) })} />{info.label[locale]}</label>)}
        </fieldset>)}</div></section>)}
      {editable && <AddChoice choices={shops.filter(s => !Object.hasOwn(pricing.shopCoverage, s.id))} label={c.shop} actionLabel={c.addShop} add={id => changeCoverage(id, { standard: [], express: [] })} />}
    </section>
  </MarketplaceForm>;
}

function RateOverrides({ locale, label, choiceLabel, values, choices, editable, change }: { locale: Locale; label: string; choiceLabel: string; values: Record<string, number>; choices: Choice[]; editable: boolean; change: (values: Record<string, number>) => void }) {
  const c = marketplaceCopy[locale];
  return <section className="market-section"><h2>{label}</h2>{Object.entries(values).map(([id, value]) => <div key={id} className="market-add market-row"><NumberField label={`${choices.find(choice => choice.id === id)?.name ?? id} · ${c.rate}`} value={value} locale={locale} max={10000} change={n => change({ ...values, [id]: n })} />
    <button type="button" className="bo-button bo-button-secondary" onClick={() => { const next = { ...values }; delete next[id]; change(next); }}>{c.remove}</button></div>)}
    {editable && <AddChoice label={choiceLabel} actionLabel={c.add} choices={choices.filter(choice => !Object.hasOwn(values, choice.id))} add={id => change({ ...values, [id]: 1000 })} />}
    {!editable && !Object.keys(values).length && <p className="bo-muted">{c.noData}</p>}
  </section>;
}

function SettlementForm({ initial, days, version, locale, editable, shops, categories }: { initial: Finance; days: number; version: string | null; locale: Locale; editable: boolean; shops: Choice[]; categories: Choice[] }) {
  const c = marketplaceCopy[locale], [finance, setFinance] = useState(initial), [returnDays, setReturnDays] = useState(days);
  return <MarketplaceForm endpoint="settings" locale={locale} editable={editable} payload={() => ({ version, returnWindowDays: returnDays, finance: {
    defaultCommissionBps: finance.defaultCommissionBps, categoryCommissionBps: finance.categoryCommissionBps, shopCommissionBps: finance.shopCommissionBps } })}>
    <p>{c.rateHelp}</p><div className="market-grid"><NumberField label={c.commission} value={finance.defaultCommissionBps} locale={locale} max={10000} change={n => setFinance({ ...finance, defaultCommissionBps: n })} />
      <NumberField label={c.returnDays} value={returnDays} locale={locale} max={90} change={setReturnDays} /></div>
    <RateOverrides locale={locale} label={c.categoryCommission} choiceLabel={c.category} values={finance.categoryCommissionBps} choices={categories} editable={editable} change={values => setFinance({ ...finance, categoryCommissionBps: values })} />
    <RateOverrides locale={locale} label={c.shopCommission} choiceLabel={c.shop} values={finance.shopCommissionBps} choices={shops} editable={editable} change={values => setFinance({ ...finance, shopCommissionBps: values })} />
  </MarketplaceForm>;
}
function RankingForm({ initial, version, locale, editable }: { initial: MarketplacePolicy["ranking"]; version: string | null; locale: Locale; editable: boolean }) {
  const c = marketplaceCopy[locale], [ranking, setRanking] = useState(initial);
  return <MarketplaceForm endpoint="settings" locale={locale} editable={editable} payload={() => ({ version, ranking })}>
    <p>{c.weightsHelp}</p><div className="market-grid">{(["price", "rating", "dispatch", "stock", "verification"] as const).map(key => <NumberField key={key} label={c[key]} value={ranking[key]} locale={locale} max={100} step={0.01} change={n => setRanking({ ...ranking, [key]: n })} />)}</div>
  </MarketplaceForm>;
}

export function SettingsForms({ tab, value, version, locale, editable, shops, categories }: { tab: "delivery" | "settlement" | "ranking"; value: MarketplacePolicy; version: string | null; locale: Locale; editable: boolean; shops: Choice[]; categories: Choice[] }) {
  if (tab === "delivery") return <DeliveryForm initial={value.pricing} version={version} locale={locale} editable={editable} shops={shops} />;
  if (tab === "settlement") return <SettlementForm initial={value.finance} days={value.returnWindowDays} version={version} locale={locale} editable={editable} shops={shops} categories={categories} />;
  return <RankingForm initial={value.ranking} version={version} locale={locale} editable={editable} />;
}

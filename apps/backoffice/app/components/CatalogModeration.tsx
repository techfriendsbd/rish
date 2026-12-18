"use client";

import { useState } from "react";
import type { staffCatalog } from "@rish/core/catalog";
import { catalogCopy } from "@rish/core/catalog/copy";
import { displaySpec, Feedback, Field, SpecEditor, SpecList, useCatalogMutation } from "@rish/core/catalog/ui";
import { formatDate, formatNumber, formatTaka, type Locale } from "@rish/core/i18n";
import { moderationAllowed } from "@rish/core/catalog/contracts";

type Data = Awaited<ReturnType<typeof staffCatalog>>;
type Listing = Data["listings"][number];
const endpoint = "/backoffice/api/catalog";
const actions = ["approved", "declined", "unpublished"] as const;

export function Moderation({ data, locale, editable }: { data: Data; locale: Locale; editable: boolean }) {
  const c = catalogCopy[locale];
  const [filter, setFilter] = useState("pending");
  const [query, setQuery] = useState("");
  const listings = data.listings.filter(row => (filter === "all" || row.offer.status === filter) &&
    [row.product.name, row.offer.sku, row.shop.name, row.offer.id].some(value => value.toLowerCase().includes(query.toLowerCase())));
  return <>
    <section className="catalog-section">
      <h2>{c.listings}</h2>
      <div className="vendor-grid">
        <Field label={c.search}><input type="search" value={query} onChange={event => setQuery(event.target.value)} /></Field>
        <Field label={c.status}><select value={filter} onChange={event => setFilter(event.target.value)}>
          {(["all", "pending", ...actions] as const).map(status => <option key={status} value={status}>{c[status]}</option>)}
        </select></Field>
      </div>
      {listings.length ? <ul className="catalog-list">{listings.map(row => <li key={row.offer.id}>
        <div className="catalog-row"><h3>{row.product.name} · {row.variant.name}</h3><strong className="catalog-status" data-status={row.offer.status}>{c[row.offer.status]}</strong></div>
        <div className="catalog-row"><span>{row.shop.name} · {row.offer.sku} · {row.category.name[locale]}</span>
          <span>{formatTaka(row.offer.pricePoisha, locale)} · {c.stock} {formatNumber(row.quantity, locale)}</span></div>
        {row.offer.reason && <p>{row.offer.reason}</p>}
        <details><summary>{c.specs}</summary>
          <h3>{c.vendorListed}</h3><SpecList fields={row.category.template.fields} locale={locale} values={row.offer.vendorSpecs} />
          {row.variant.verificationSource && <><h3>{c.brandVerified}</h3><SpecList fields={row.category.template.fields} locale={locale} values={row.variant.brandSpecs} /><p>{c.source} · {row.variant.verificationSource}</p></>}
          <ul className="catalog-photos">{data.photos.filter(photo => photo.offerId === row.offer.id).map(photo => <li key={photo.id}>
            {/* eslint-disable-next-line @next/next/no-img-element -- private, authorized upload */}
            <a href={"/backoffice/api/catalog/photos/" + photo.id} target="_blank" rel="noreferrer"><img src={"/backoffice/api/catalog/photos/" + photo.id} alt={photo.name} width={120} height={120} /></a>
          </li>)}</ul>
        </details>
        <details><summary>{c.history}</summary><ul className="vendor-history">{data.history.filter(event => event.offerId === row.offer.id).map(event => <li key={event.id}>
          <strong>{c[event.status]}</strong><span>{event.actorLabel}</span><time>{formatDate(event.occurredAt, locale, { dateStyle: "medium", timeStyle: "short" })}</time>
          {event.reason && <p>{event.reason}</p>}
        </li>)}</ul></details>
        {editable && <>
          {row.product.brandId && <details><summary>{c.verifyValues}</summary><VerifyForm key={row.variant.verificationSource ?? ""} row={row} locale={locale} /></details>}
          <DecisionForm key={row.offer.revision} locale={locale} choices={actions.filter(status => moderationAllowed(row.offer.status, status) && !(status === "approved" && row.shop.suspendedAt)).map(status =>
            ({ value: status, label: c[status === "approved" ? "approve" : status === "declined" ? "decline" : "unpublish"] }))}
            request={(status, reason) => ({ action: "moderate", offerId: row.offer.id, revision: row.offer.revision, status, reason })} />
        </>}
      </li>)}</ul> : <p className="vendor-muted">{c.noMatches}</p>}
    </section>
    <section className="catalog-section"><h2>{c.reports}</h2>
      {data.reports.length ? <ul className="catalog-list">{data.reports.map(report => {
        const row = data.listings.find(listing => listing.offer.id === report.offerId);
        return <li key={report.id}>
          <div className="catalog-row"><h3>{row?.product.name} · {row?.shop.name}</h3><strong>{c[report.status]}</strong></div>
          <p>{row?.category.template.fields.find(field => field.key === report.field)?.label[locale] ?? c.listing} · {report.source === "brand" ? c.brandVerified : report.source === "vendor" ? c.vendorListed : c.listing}</p>
          <p>{c.reportedValue} · {displaySpec(report.reportedValue, locale)}</p>
          <p>{report.reason}</p>
          <time className="vendor-muted">{formatDate(report.createdAt, locale)}</time>
          {report.decisionReason && <p>{report.decisionReason} · {report.decidedAt && formatDate(report.decidedAt, locale)}</p>}
          {editable && report.status === "open" && <DecisionForm locale={locale} choices={[{ value: "resolved", label: c.resolve }, { value: "dismissed", label: c.dismiss }]}
            request={(status, reason) => ({ action: "report", reportId: report.id, status, reason })} />}
        </li>;
      })}</ul> : <p>{c.noReports}</p>}
    </section>
  </>;
}

function VerifyForm({ row, locale }: { row: Listing; locale: Locale }) {
  const c = catalogCopy[locale];
  const [values, setValues] = useState(row.variant.brandSpecs);
  const [source, setSource] = useState(row.variant.verificationSource ?? "");
  const mutation = useCatalogMutation(endpoint);
  return <form className="catalog-form" onSubmit={event => { event.preventDefault(); void mutation.submit({ action: "verify", variantId: row.variant.id, values, source }); }}>
    <SpecEditor partial fields={row.category.template.fields} locale={locale} values={values} onChange={setValues} />
    <Field label={c.source} hint={c.sourceHelp}><input required maxLength={1000} value={source} onChange={event => setSource(event.target.value)} /></Field>
    <div className="catalog-actions"><button className="auth-button auth-button-primary" disabled={mutation.pending}>{c.save}</button></div>
    <Feedback locale={locale} {...mutation} />
  </form>;
}

function DecisionForm({ locale, choices, request }: {
  locale: Locale; choices: { value: string; label: string }[]; request: (choice: string, reason: string) => unknown;
}) {
  const c = catalogCopy[locale];
  const [choice, setChoice] = useState("");
  const [reason, setReason] = useState("");
  const mutation = useCatalogMutation(endpoint);
  if (!choices.length) return null;
  return <form className="catalog-inline-form" onSubmit={event => {
    event.preventDefault(); void mutation.submit(request(choice, reason), () => { setChoice(""); setReason(""); });
  }}>
    <Field label={c.status}><select required value={choice} onChange={event => setChoice(event.target.value)}>
      <option value="">{c.select}</option>{choices.map(action => <option key={action.value} value={action.value}>{action.label}</option>)}
    </select></Field>
    <Field label={c.reason}><textarea required maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /></Field>
    <div className="catalog-actions"><button className="auth-button auth-button-primary" disabled={mutation.pending || !choice}>{choices.find(action => action.value === choice)?.label ?? c.save}</button></div>
    <Feedback locale={locale} {...mutation} />
  </form>;
}

export function ShopAccess({ data, locale, editable }: { data: Data; locale: Locale; editable: boolean }) {
  const c = catalogCopy[locale];
  return <section className="catalog-section"><h2>{c.shops}</h2><p>{c.suspendHelp}</p><p className="vendor-muted">{c.orderPending}</p>
    <ul className="catalog-list">{data.shops.map(shop => {
      const affected = data.listings.filter(row => row.shop.id === shop.id && row.offer.status === "approved");
      const status = shop.suspendedAt ? "suspended" : "active";
      return <li key={shop.id}>
        <div className="catalog-row"><h3>{shop.name}</h3><strong className="catalog-status" data-status={status}>{c[status]}</strong></div>
        {shop.suspensionReason && <p>{shop.suspensionReason}</p>}
        <details><summary>{c.affected} ({formatNumber(affected.length, locale)})</summary>
          <ul>{affected.map(row => <li key={row.offer.id}>{row.product.name} · {row.variant.name} · {row.offer.sku}</li>)}</ul>
        </details>
        {editable && <DecisionForm key={status} locale={locale} choices={[{ value: status === "active" ? "suspend" : "reinstate", label: status === "active" ? c.suspend : c.reinstate }]}
          request={(choice, reason) => ({ action: "suspend", shopId: shop.id, suspended: choice === "suspend", reason })} />}
      </li>;
    })}</ul>
  </section>;
}

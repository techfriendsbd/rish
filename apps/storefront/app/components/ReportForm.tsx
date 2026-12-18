"use client";

import { useState } from "react";
import type { publicCatalog } from "@rish/core/catalog";
import { catalogCopy } from "@rish/core/catalog/copy";
import { Feedback, Field, useCatalogMutation } from "@rish/core/catalog/ui";
import type { Locale } from "@rish/core/i18n";

export function ReportForm({ row, locale }: { row: Awaited<ReturnType<typeof publicCatalog>>[number]; locale: Locale }) {
  const c = catalogCopy[locale];
  const [selection, setSelection] = useState("listing:listing");
  const [reason, setReason] = useState("");
  const mutation = useCatalogMutation("/api/catalog/reports");
  return <form className="catalog-inline-form" onSubmit={event => {
    event.preventDefault(); const [source, field] = selection.split(":"); void mutation.submit({ offerId: row.offer.id, source, field, reason }, () => setReason(""));
  }}>
    <Field label={c.field}><select value={selection} onChange={event => setSelection(event.target.value)}>
      <option value="listing:listing">{c.listing}</option>
      {row.category.template.fields.flatMap(field => Object.hasOwn(row.variant.brandSpecs, field.key) ?
        [<option key={"brand:" + field.key} value={"brand:" + field.key}>{field.label[locale]} · {c.brandVerified}</option>] :
        Object.hasOwn(row.offer.vendorSpecs, field.key) ? [<option key={"vendor:" + field.key} value={"vendor:" + field.key}>{field.label[locale]} · {c.vendorListed}</option>] : [])}
    </select></Field>
    <Field label={c.reportIssue}><textarea required value={reason} maxLength={1000} onChange={event => setReason(event.target.value)} /></Field>
    <div className="catalog-actions"><button className="auth-button auth-button-primary" disabled={mutation.pending}>{c.report}</button></div>
    {mutation.feedback?.code === "saved" ? <p role="status">{c.reportSent}</p> : <Feedback locale={locale} {...mutation} />}
  </form>;
}

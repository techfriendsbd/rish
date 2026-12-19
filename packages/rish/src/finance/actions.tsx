"use client";

import { useId } from "react";
import { ActionForm } from "../fulfillment/ui";
import type { Locale } from "../i18n";
import { parseAdjustmentPoisha } from "./contracts";
import { financeCopy } from "./copy";
import type { LedgerRow } from "./service";

const endpoint = "/backoffice/api/finance";
const money = (data: FormData) => parseAdjustmentPoisha(String(data.get("amount") ?? ""));
function Note({ locale }: { locale: Locale }) {
  return <label>{financeCopy[locale].note}<textarea name="reason" required maxLength={1000} rows={2} /></label>;
}
export function RecordCollection({ locale, parcelId }: { locale: Locale; parcelId?: string }) {
  const c = financeCopy[locale];
  return <details className="finance-action"><summary>{c.recordCod}</summary>
    <ActionForm endpoint={endpoint} locale={locale} label={c.recordCod}
      body={data => ({ action: "record_cod", provider: data.get("provider"), reference: data.get("reference"),
        amountPoisha: money(data), parcelId: parcelId || data.get("parcelId") || undefined })}>
      <p className="finance-muted">{c.collectionHelp}</p>
      {!parcelId && <label>{c.parcel}<input name="parcelId" maxLength={36} /></label>}
      <label>{c.provider}<input name="provider" required maxLength={100} /></label>
      <label>{c.reference}<input name="reference" required maxLength={160} /></label>
      <label>{c.amount}<input name="amount" inputMode="decimal" required maxLength={12} /></label>
    </ActionForm>
  </details>;
}
export function MatchCollection({ locale, id, parcelId }: { locale: Locale; id: string; parcelId: string | null }) {
  const c = financeCopy[locale];
  return <details className="finance-action"><summary>{c.matchCod}</summary>
    <ActionForm endpoint={endpoint} locale={locale} label={c.matchCod}
      body={data => ({ action: "match_cod", collectionId: id, parcelId: data.get("parcelId") || null, reason: data.get("reason") })}>
      <label>{c.parcel}<input name="parcelId" maxLength={36} defaultValue={parcelId ?? ""} /></label>
      <p className="finance-muted">{c.unmatch}</p><Note locale={locale} />
    </ActionForm></details>;
}
export function ReviewException({ locale, id }: { locale: Locale; id: string }) {
  const c = financeCopy[locale];
  return <details className="finance-action"><summary>{c.markReviewed}</summary>
    <ActionForm endpoint={endpoint} locale={locale} label={c.markReviewed} body={data => ({ action: "review_exception", exceptionId: id, note: data.get("reason") })}>
      <Note locale={locale} />
    </ActionForm></details>;
}
export function PreparePayout({ locale, cutoff, refresh = false }: { locale: Locale; cutoff: string; refresh?: boolean }) {
  const c = financeCopy[locale], label = refresh ? c.refreshDraft : c.prepare;
  const id = useId();
  return <ActionForm endpoint={endpoint} locale={locale} label={label} body={data => ({ action: "prepare", cutoff: refresh ? cutoff : data.get("cutoff") })}>
    {!refresh && <label htmlFor={id}>{c.cutoff}<input id={id} name="cutoff" type="date" defaultValue={cutoff} max={cutoff} required /></label>}
  </ActionForm>;
}
export function ParcelFinanceActions({ locale, row }: { locale: Locale; row: LedgerRow }) {
  const c = financeCopy[locale];
  return <div className="finance-row-actions">
    {row.paymentMethod === "cod" && row.deliveredAt && <RecordCollection locale={locale} parcelId={row.parcelId} />}
    {row.placed && <details className="finance-action"><summary>{c.adjust}</summary>
      <ActionForm endpoint={endpoint} locale={locale} label={c.adjust} body={data => ({ action: "adjust", parcelId: row.parcelId,
        reference: data.get("reference"), amountPoisha: money(data), reason: data.get("reason") })}>
        <p className="finance-muted">{c.adjustmentHelp}</p><label>{c.reference}<input required name="reference" maxLength={160} /></label>
        <label>{c.amount}<input required name="amount" inputMode="decimal" maxLength={12} /></label><Note locale={locale} />
      </ActionForm></details>}
    {row.placed && row.policySource === "legacy_estimate" && <details className="finance-action"><summary>{c.confirmPolicy}</summary>
      <ActionForm endpoint={endpoint} locale={locale} label={c.confirmPolicy}
        body={data => ({ action: "confirm_policy", parcelId: row.parcelId, reason: data.get("reason") })}>
        <p className="finance-muted">{c.confirmPolicyHelp}</p><Note locale={locale} />
      </ActionForm></details>}
    {row.refund?.status === "pending" && <ActionForm endpoint={"/backoffice/api/orders/parcels/" + row.parcelId} locale={locale} label={c.approveRefund} body={() => ({ action: "approve_refund" })} />}
    {row.refund?.status === "approved" && <details className="finance-action"><summary>{c.recordRefund}</summary>
      <ActionForm endpoint={"/backoffice/api/orders/parcels/" + row.parcelId} locale={locale} label={c.recordRefund}
        body={data => ({ action: "record_refund", reference: data.get("reference") })}>
        <p className="finance-muted">{c.refundHelp}</p><label>{c.refundRef}<input required name="reference" maxLength={1000} /></label>
      </ActionForm></details>}
  </div>;
}

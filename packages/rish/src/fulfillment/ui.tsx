"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { formatDate, formatNumber, formatTaka, type Locale } from "../i18n";
import type { ParcelDetail, staffOrder } from "./service";
import { canReturn, canReview, transitions, type ParcelActionName } from "./contracts";
import { fulfillmentCopy } from "./copy";

type Copy = (typeof fulfillmentCopy)[Locale];
const date = (value: Date, locale: Locale) => formatDate(new Date(value), locale, { dateStyle: "medium", timeStyle: "short" });

export function ActionForm({ endpoint, locale, label, body, children, secondary = false }: {
  endpoint: string; locale: Locale; label: string; body: (data: FormData) => unknown; children?: ReactNode; secondary?: boolean;
}) {
  const router = useRouter();
  const c = fulfillmentCopy[locale];
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<"saved" | "error" | "conflict" | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    setPending(true);
    setFeedback(null);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body(new FormData(form))) });
      if (!response.ok) {
        setFeedback(response.status === 409 ? "conflict" : "error");
        return;
      }
      setFeedback("saved");
      form.reset();
      router.refresh();
    } catch { setFeedback("error"); }
    finally { setPending(false); }
  }
  return <form className="fulfillment-form" onSubmit={submit}>
    {children}
    <button type="submit" className={secondary ? "fulfillment-button secondary" : "fulfillment-button"} disabled={pending}>{pending ? c.saving : label}</button>
    {feedback && <p className={feedback === "saved" ? "fulfillment-feedback" : "fulfillment-error"} role={feedback === "saved" ? "status" : "alert"}>{c[feedback]}</p>}
  </form>;
}

function ParcelAction({ action, endpoint, locale, codRefusal }: { action: ParcelActionName; endpoint: string; locale: Locale; codRefusal?: boolean }) {
  const c = fulfillmentCopy[locale];
  const reason = ["cancel", "request_return", "decline_return", "exception"].includes(action);
  const fields = action === "ship" || action === "record_refund" || reason;
  const form = <ActionForm endpoint={endpoint} locale={locale} label={c.actions[action]} secondary={action === "cancel" || action === "decline_return"}
    body={data => action === "ship" ? { action, tracking: { courier: data.get("courier"), number: data.get("number"), url: data.get("url") || undefined } } :
      reason ? { action, reason: data.get("reason"), ...(action === "exception" && data.get("codRefusal") ? { reasonCode: "cod_refusal" } : {}) } : action === "record_refund" ? { action, reference: data.get("reference") } : { action }}>
    {reason && <label>{c.reason}<textarea name="reason" required maxLength={1000} rows={2} /></label>}
    {action === "exception" && codRefusal && <label className="fulfillment-check"><input type="checkbox" name="codRefusal" />{locale === "en" ? "Buyer refused COD at delivery" : "ডেলিভারির সময় ক্রেতা ক্যাশ অন ডেলিভারি প্রত্যাখ্যান করেছেন"}</label>}
    {action === "ship" && <><label>{c.courier}<input name="courier" required maxLength={100} /></label>
      <label>{c.trackingNumber}<input name="number" required maxLength={120} /></label>
      <label>{c.trackingUrl}<input name="url" type="url" maxLength={2048} placeholder="https://" /></label></>}
    {action === "record_refund" && <><p className="fulfillment-muted">{c.refundHelp}</p><label>{c.refundReference}<input name="reference" required maxLength={1000} /></label></>}
  </ActionForm>;
  return fields ? <details className="fulfillment-action"><summary>{c.actions[action]}</summary>{form}</details> : form;
}

function Timeline({ detail, locale, internal }: { detail: ParcelDetail; locale: Locale; internal?: boolean }) {
  const c = fulfillmentCopy[locale];
  return <ol className="fulfillment-timeline" aria-label={c.history}>
    {detail.events.map((event, index) => <li key={event.id} className={index === 0 ? "latest" : undefined}>
      <div><strong>{internal && event.kind in c.actions ? c.actions[event.kind as keyof Copy["actions"]] : c.statuses[event.after]}</strong>
        {event.reasonCode === "cod_refusal" && <p>{locale === "en" ? "Doorstep COD refusal" : "ডেলিভারির সময় ক্যাশ অন ডেলিভারি প্রত্যাখ্যান"}</p>}{event.reason && <p>{event.reason}</p>}
      </div><time dateTime={new Date(event.createdAt).toISOString()}>{date(event.createdAt, locale)}</time>
    </li>)}
    <li className={detail.events.length === 0 ? "latest" : undefined}><strong>{c.placement}</strong><time dateTime={new Date(detail.placedAt).toISOString()}>{date(detail.placedAt, locale)}</time></li>
  </ol>;
}

export function ParcelPanel({ detail, locale, role, endpoint, support = false, finance = false, cod = false, children }: {
  detail: ParcelDetail; locale: Locale; role: "buyer" | "vendor" | "staff"; endpoint: string; support?: boolean; finance?: boolean; cod?: boolean; children?: ReactNode;
}) {
  const c = fulfillmentCopy[locale];
  const { parcel, refund, reviewed } = detail;
  const state = parcel.fulfillmentState;
  const placed = parcel.status === "placed";
  const nextOwner = parcel.exception ? c.supportOwner : refund && refund.status !== "recorded" ? c.financeOwner :
    ["awaiting_confirmation", "confirmed", "packed", "return_requested"].includes(state) ? c.vendorOwner :
    state === "shipped" ? c.courierOwner : state === "return_approved" ? c.buyerOwner : null;
  const options: ParcelActionName[] = role === "vendor" ? ["confirm", "pack", "ship", "deliver", "approve_return", "decline_return", "receive_return"] :
    role === "buyer" ? ["cancel", "request_return"] : support ? ["cancel", "deliver", "approve_return", "decline_return", "receive_return"] : [];
  const available = options.filter(action => transitions[action]?.from.includes(state) && (action !== "request_return" || canReturn(parcel)));
  return <section className={role === "buyer" ? "checkout-parcel fulfillment-parcel" : "fulfillment-parcel"} aria-label={parcel.shopName}>
    <header className="fulfillment-parcel-head">
      <div><h3>{role === "vendor" ? c.parcelId : parcel.shopName}</h3><p className="fulfillment-id">{role === "vendor" ? parcel.id : <>{c.parcelId} · {parcel.id}</>}</p></div>
      <strong className="fulfillment-state">{placed ? c.statuses[state] : parcel.status === "pending_payment" ? c.pendingPayment : c.expiredPayment}</strong>
    </header>
    {!placed && children}
    {role !== "buyer" && <><p className="fulfillment-muted">{c.orderId} · <bdi>{parcel.orderId}</bdi></p>
      <ul className="fulfillment-lines">{parcel.lines.map(line => <li key={line.offerId}><span>{line.name} · {line.variant} × {formatNumber(line.quantity, locale)}</span><span>{formatTaka(line.quantity * line.pricePoisha, locale)}</span></li>)}</ul>
      <p className="fulfillment-total">{formatTaka(parcel.totalPoisha, locale)}</p>
      <p>{parcel.address.name} · <bdi>{parcel.address.phone}</bdi><br />{parcel.address.addressLine}, {parcel.address.area}, {parcel.address.district}</p></>}
    {placed && <>{nextOwner && <p className="fulfillment-muted">{c.nextOwner} · {nextOwner}</p>}<Timeline detail={detail} locale={locale} internal={role === "staff"} />
      {parcel.tracking && <div className="fulfillment-tracking"><h4>{c.tracking}</h4><p>{parcel.tracking.courier} · <bdi>{parcel.tracking.number}</bdi></p>
        {parcel.tracking.url && <a href={parcel.tracking.url} target="_blank" rel="noopener noreferrer">{c.track}</a>}
        {role === "vendor" && parcel.tracking.labelUrl && <a href={parcel.tracking.labelUrl} target="_blank" rel="noopener noreferrer">{c.label}</a>}</div>}
      {children}
      {parcel.exception && <p className="fulfillment-warning">{c.exception}{role === "staff" && <> · {parcel.exception}</>}</p>}
      {refund && <div className="fulfillment-tracking"><h4>{c.refund} · {formatTaka(refund.amountPoisha, locale)}</h4><p>{c.refundStates[refund.status]}</p>
        {role === "staff" && refund.reference && <p>{c.refundReference} · {refund.reference}</p>}
        {finance && refund.status !== "recorded" && <ParcelAction action={refund.status === "pending" ? "approve_refund" : "record_refund"} endpoint={endpoint} locale={locale} />}</div>}
      {role === "buyer" && state === "delivered" && parcel.deliveredAt && <p className="fulfillment-muted">{canReturn(parcel) ?
        <>{c.returnUntil} {date(new Date(new Date(parcel.deliveredAt).getTime() + parcel.returnWindowDays * 86_400_000), locale)}. {c.returnHelp}</> : c.returnUnavailable}</p>}
      <div className="fulfillment-actions">
        {available.map(action => <ParcelAction key={action} action={action} endpoint={endpoint} locale={locale} />)}
        {role === "staff" && support && !["cancelled", "returned"].includes(state) && <ParcelAction action={parcel.exception ? "clear_exception" : "exception"} endpoint={endpoint} locale={locale} codRefusal={cod && state === "shipped"} />}
      </div>
      {role === "buyer" && canReview(parcel) && <div className="fulfillment-reviews"><h4>{c.review}</h4>{parcel.lines.map(line => <div key={line.offerId}>
        <p>{line.name} · {line.variant}</p>{reviewed.includes(line.offerId) ? <p className="fulfillment-muted">{c.reviewed}</p> :
          <details className="fulfillment-action"><summary>{c.review}</summary><ActionForm endpoint={endpoint} locale={locale} label={c.actions.review}
            body={data => ({ action: "review", offerId: line.offerId, rating: Number(data.get("rating")), body: data.get("body") })}>
            <label>{c.rating}<select name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map(r => <option key={r} value={r}>{formatNumber(r, locale)} / {formatNumber(5, locale)}</option>)}</select></label>
            <label>{c.reviewText}<textarea name="body" required maxLength={1000} rows={3} /></label>
          </ActionForm></details>}</div>)}</div>}
    </>}
  </section>;
}

export function SupportCases({ data, locale, editable }: { data: Awaited<ReturnType<typeof staffOrder>>; locale: Locale; editable: boolean }) {
  const c = fulfillmentCopy[locale];
  const endpoint = "/backoffice/api/orders/" + data.order.id + "/support";
  const actions = (status: "open" | "resolved") => ["note", "assign", status === "open" ? "resolve" : "reopen"] as const;
  return <section className="fulfillment-support" id="support-cases"><h2>{c.support}</h2>
    {editable && <details className="fulfillment-action"><summary>{c.openCase}</summary><ActionForm endpoint={endpoint} locale={locale} label={c.openCase}
      body={data => ({ action: "open", subject: data.get("subject"), note: data.get("note"), parcelId: data.get("parcelId") || undefined })}>
      <label>{c.issue}<input name="subject" required maxLength={160} /></label>
      <label>{c.parcels}<select name="parcelId"><option value="">{c.allParcels}</option>{data.parcels.map(({ parcel }) => <option value={parcel.id} key={parcel.id}>{parcel.shopName}</option>)}</select></label>
      <label>{c.note}<textarea name="note" required maxLength={1000} rows={3} /></label>
    </ActionForm></details>}
    {data.cases.length === 0 && <p>{c.noCases}</p>}
    {data.cases.map(({ record, owner, events }) => <article key={record.id} className="fulfillment-case">
      <h3>{record.subject}</h3><p>{c[record.status]} · {c.owner} · {owner ?? c.unassigned}</p>
      <p className="fulfillment-muted">{record.parcelId ? data.parcels.find(p => p.parcel.id === record.parcelId)?.parcel.shopName : c.allParcels}</p>
      <h4>{c.caseHistory}</h4><ol className="fulfillment-timeline">{events.map(event => <li key={event.id}><div>
        <strong>{event.kind === "open" ? c.openCase : event.kind === "note" ? c.addNote : event.kind === "assign" ? c.assign : event.kind === "resolve" ? c.resolve : c.reopen}</strong>
        <p>{event.note}</p><p className="fulfillment-muted">{event.actorLabel}</p></div><time dateTime={new Date(event.createdAt).toISOString()}>{date(event.createdAt, locale)}</time></li>)}</ol>
      {editable && <div className="fulfillment-actions">{actions(record.status).map(action => <details className="fulfillment-action" key={action}><summary>{action === "note" ? c.addNote : c[action]}</summary>
        <ActionForm endpoint={endpoint} locale={locale} label={action === "note" ? c.addNote : c[action]} body={form => ({ action, caseId: record.id, note: form.get("note"), ...(action === "assign" ? { ownerId: form.get("ownerId") } : {}) })}>
          {action === "assign" && <label>{c.owner}<select name="ownerId" required defaultValue={record.ownerId ?? undefined}>{data.assignees.map(assignee => <option key={assignee.id} value={assignee.id}>{assignee.email}</option>)}</select></label>}
          <label>{c.note}<textarea name="note" required maxLength={1000} rows={2} /></label>
        </ActionForm></details>)}</div>}
    </article>)}
  </section>;
}

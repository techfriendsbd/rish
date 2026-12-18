import type { BusinessProfile } from "@rish/db/vendor-schema";
import { formatDate, type Locale } from "../i18n";
import { documentKinds, type DocumentMetadata } from "./contracts";
import { vendorCopy } from "./copy";

export function ProfileDetails({ locale, profile }: { locale: Locale; profile: BusinessProfile }) {
  const copy = vendorCopy[locale];
  return <dl className="vendor-details">
    {(["businessName", "vendorType", "contactName", "phone", "address", "payoutMethod", "payoutProvider", "payoutAccount"] as const).map(field =>
      <div key={field}><dt>{copy[field]}</dt><dd><bdi>{field === "vendorType" ? copy[profile.vendorType] :
        field === "payoutMethod" ? copy[profile.payoutMethod] : profile[field] || "—"}</bdi></dd></div>)}
  </dl>;
}

export function DocumentList({ locale, files, prefix }: { locale: Locale; files: DocumentMetadata[]; prefix: string }) {
  const copy = vendorCopy[locale];
  return <ul className="vendor-file-list">
    {documentKinds.map(kind => {
      const file = files.find(item => item.kind === kind);
      return <li key={kind}><strong>{copy[kind]}</strong>{file
        ? <a className="auth-link" href={prefix + file.id}><bdi>{file.name}</bdi></a>
        : <span className="vendor-muted">{copy.noFile}</span>}</li>;
    })}
  </ul>;
}

export type HistoryEntry = {
  id: string; kind: "submitted" | "corrections" | "accepted" | "declined" | "note";
  reason: string | null; submission: number; occurredAt: Date; actorLabel?: string | null;
  snapshot?: { profile: BusinessProfile; documentIds: string[] } | null;
};

export function History({ locale, history, reviewer = false, historyFiles = [] }: { locale: Locale; history: HistoryEntry[]; reviewer?: boolean; historyFiles?: DocumentMetadata[] }) {
  const copy = vendorCopy[locale];
  if (!history.length) return null;
  return <section className="vendor-section">
    <h2>{copy.history}</h2>
    <ol className="vendor-history">{history.map(event => <li key={event.id}>
      <div className="vendor-line"><strong>{event.kind === "submitted" ? copy.submittedOn : copy[event.kind]} · {copy.submission} {event.submission.toLocaleString(locale)}</strong>
        <time dateTime={event.occurredAt.toISOString()}>{formatDate(event.occurredAt, locale, { dateStyle: "medium", timeStyle: "short" })}</time></div>
      {reviewer && event.actorLabel && <p className="vendor-muted"><bdi>{event.actorLabel}</bdi></p>}
      {event.reason && <p className="vendor-reason">{event.reason}</p>}
      {reviewer && event.snapshot && <details><summary>{copy.business} · {copy.documents}</summary>
        <ProfileDetails locale={locale} profile={event.snapshot.profile} />
        {event.snapshot.documentIds.length > 0 && <DocumentList locale={locale} prefix="/backoffice/api/vendor-documents/"
          files={historyFiles.filter(file => event.snapshot?.documentIds.includes(file.id))} />}
      </details>}
    </li>)}</ol>
  </section>;
}

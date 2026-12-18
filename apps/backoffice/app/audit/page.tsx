import { redirect } from "next/navigation";
import type { AuditSnapshot } from "@rish/db/backoffice-schema";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { listStaffAudit } from "@rish/core/backoffice/staff";
import { formatDate, type Locale } from "@rish/core/i18n";
import { getPreferences } from "@rish/core/server-preferences";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";
import { statusSchema } from "@rish/core/vendor/contracts";
import { vendorCopy } from "@rish/core/vendor/copy";
import { staffCopy } from "../components/copy";

function Snapshot({ snapshot, locale }: { snapshot: AuditSnapshot | null; locale: Locale }) {
  const copy = staffCopy[locale];
  if (!snapshot) return <p className="bo-muted">—</p>;
  const status = typeof snapshot.status === "string" ? snapshot.status : null;
  const vendorStatus = statusSchema.safeParse(status);
  const statusLabel = vendorStatus.success ? vendorCopy[locale][vendorStatus.data] :
    status === "invited" || status === "active" || status === "disabled" ? copy[status] : status;
  const permissions = snapshot.permissions as string[] | undefined;
  const expiry = typeof snapshot.invitationExpiresAt === "string" ? new Date(snapshot.invitationExpiresAt) : null;
  return <div className="bo-snapshot">
    {statusLabel && <p>{statusLabel}</p>}
    {typeof snapshot.submission === "number" && <p>{vendorCopy[locale].submission} {snapshot.submission.toLocaleString(locale)}</p>}
    {permissions && <p className="bo-muted">{snapshot.superadmin ? copy.fullAccess : permissions.length
      ? permissions.map(permission => copy.permissions[permission as keyof typeof copy.permissions] ?? permission).join(" · ")
      : copy.noPermissions}</p>}
    {expiry && <p className="bo-muted">{copy.invitationExpires} <time dateTime={expiry.toISOString()}>{formatDate(expiry, locale, { dateStyle: "medium", timeStyle: "short" })}</time></p>}
  </div>;
}

export default async function Audit({ searchParams }: PageProps<"/audit">) {
  const [{ locale }, principal, query] = await Promise.all([getPreferences(), getBackofficeSession(), searchParams]);
  if (!principal) redirect("/sign-in");
  const copy = staffCopy[locale];
  if (!principal.superadmin) return <AccessFrame locale={locale} principal={principal} current="audit"><PermissionDenied locale={locale} /></AccessFrame>;

  const requested = Number(query.page ?? 1);
  const page = Number.isSafeInteger(requested) && requested > 0 && requested < 1000000 ? requested : 1;
  const { entries, hasMore } = await listStaffAudit(await staffToken(), page);
  return <AccessFrame locale={locale} principal={principal} current="audit">
    <div className="bo-heading"><h1>{copy.audit}</h1></div>
    {entries.length ? <ol className="bo-audit-list">
      {entries.map(entry => <li key={entry.id} className="bo-audit-entry">
        <div className="bo-audit-meta">
          <time dateTime={entry.occurredAt.toISOString()}>{formatDate(entry.occurredAt, locale, { dateStyle: "medium", timeStyle: "short" })}</time>
          <h2>{copy.actions[entry.action as keyof typeof copy.actions] ?? (entry.action.startsWith("vendor.") ? vendorCopy[locale][entry.action.slice(7) as "note" | "corrections" | "accepted" | "declined"] ?? entry.action : entry.action)}</h2>
          <dl>
            <div><dt>{copy.actor}</dt><dd><bdi>{entry.actorAccountId ? entry.actorLabel : copy.system}</bdi></dd></div>
            <div><dt>{copy.target}</dt><dd><bdi>{entry.targetLabel || entry.targetId}</bdi></dd></div>
          </dl>
        </div>
        <div className="bo-audit-values">
          <section><h3>{copy.before}</h3><Snapshot snapshot={entry.before} locale={locale} /></section>
          <section><h3>{copy.after}</h3><Snapshot snapshot={entry.after} locale={locale} /></section>
        </div>
      </li>)}
    </ol> : <p className="bo-muted">{copy.noHistory}</p>}
    <nav aria-label={copy.audit} className="bo-pagination">
      {page > 1 && <a className="auth-link" href={`/backoffice/audit?page=${page - 1}`}>{copy.previous}</a>}
      {hasMore && <a className="auth-link" href={`/backoffice/audit?page=${page + 1}`}>{copy.next}</a>}
    </nav>
  </AccessFrame>;
}

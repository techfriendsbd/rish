import { redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows } from "@rish/core/backoffice/contracts";
import { getPreferences } from "@rish/core/server-preferences";
import { workloadReport } from "@rish/core/marketplace/reports";
import { formatDate, formatNumber } from "@rish/core/i18n";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";
import { LaunchMetrics } from "../components/LaunchMetrics";
import { marketplaceCopy } from "../components/MarketplaceCopy";

export default async function ReportsPage() {
  const [{ locale }, principal] = await Promise.all([getPreferences(), getBackofficeSession()]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "orders.read") && !allows(principal, "vendor.application.read")) return <PermissionDenied locale={locale} />;
  const c = marketplaceCopy[locale], data = await workloadReport(await staffToken());
  const n = (value: number) => formatNumber(value, locale, { maximumFractionDigits: 1 });
  const time = (value: Date | null) => value ? formatDate(value, locale, { dateStyle: "medium", timeStyle: "short" }) : "—";
  return <AccessFrame locale={locale} principal={principal} current="reports"><section className="market-page"><h1>{c.reports}</h1>
    {data.applications && <section className="market-section"><div className="market-row-heading"><h2>{c.applicationReport}</h2><a href="/backoffice/api/reports/export?kind=applications">{c.export}</a></div>
      <dl className="market-metrics"><div><dt>{c.backlog}</dt><dd>{n(data.applications.submitted)}</dd></div><div><dt>{c.corrections}</dt><dd>{n(data.applications.corrections)}</dd></div>
        <div><dt>{c.decisions}</dt><dd>{n(data.applications.completed)}</dd></div><div><dt>{c.decisionTime}</dt><dd>{data.applications.averageHours === null ? "—" : n(data.applications.averageHours)}</dd></div></dl><p className="bo-muted">{c.decisionHelp}</p>
      <h3>{c.byStatus}</h3>{data.applications.backlog.length ? <ul className="market-report-list">{data.applications.backlog.slice(0, 50).map(row => <li key={row.id}><a href={`/backoffice/applications/${row.id}`}>{row.id}</a><span>{row.status === "submitted" ? c.backlog : c.corrections}</span><time>{time(row.submittedAt)}</time></li>)}</ul> : <p>{c.noData}</p>}
      {data.applications.backlog.length > 50 && <p>{c.showMore}</p>}
    </section>}
    {data.operations && <section className="market-section"><div className="market-row-heading"><h2>{c.operationsReport}</h2><a href="/backoffice/api/reports/export?kind=operations">{c.export}</a></div>
      <dl className="market-metrics"><div><dt>{c.unresolved}</dt><dd>{n(data.operations.exceptions.length)}</dd></div><div><dt>{c.open}</dt><dd>{n(data.operations.open)}</dd></div><div><dt>{c.resolved}</dt><dd>{n(data.operations.resolved)}</dd></div></dl>
      <h3>{c.unresolved}</h3>{data.operations.exceptions.length ? <ul className="market-report-list">{data.operations.exceptions.slice(0, 50).map(row => <li key={row.id}><a href={`/backoffice/orders/${row.orderId}`}>{row.id}</a><span>{row.shopName}</span><time>{time(row.changedAt)}</time></li>)}</ul> : <p>{c.noData}</p>}
      <h3>{c.workload}</h3>{data.operations.workload.length ? <ul className="market-report-list">{data.operations.workload.map((row, index) => <li key={index}><bdi>{row.owner ?? c.unassigned}</bdi><span>{c.open} · {n(row.open)}</span><span>{c.resolved} · {n(row.resolved)}</span></li>)}</ul> : <p>{c.noData}</p>}
      {data.operations.exceptions.length > 50 && <p>{c.showMore}</p>}
    </section>}
    {data.operations && <LaunchMetrics locale={locale} metrics={data.operations.metrics} />}
  </section></AccessFrame>;
}

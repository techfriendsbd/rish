import { redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows } from "@rish/core/backoffice/contracts";
import { staffFinance } from "@rish/core/finance";
import { financeCopy } from "@rish/core/finance/copy";
import { CollectionTables, EarningsTable, FinanceSummary, PaymentTables, PayoutHistory } from "@rish/core/finance/ui";
import { PreparePayout } from "@rish/core/finance/actions";
import { formatNumber } from "@rish/core/i18n";
import { getPreferences } from "@rish/core/server-preferences";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";

const tabs = ["ledger", "payments", "cod", "payouts"] as const;
export default async function Page({ searchParams }: PageProps<"/finance">) {
  const [{ locale }, principal, query] = await Promise.all([getPreferences(), getBackofficeSession(), searchParams]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "finance.read")) return <PermissionDenied locale={locale} />;
  const c = financeCopy[locale], editable = allows(principal, "finance.manage");
  const tab = tabs.find(t => t === query.view) ?? "ledger";
  const q = typeof query.q === "string" ? query.q.slice(0, 160) : "";
  const data = await staffFinance(await staffToken(), q);
  return <AccessFrame locale={locale} principal={principal} current="finance"><section className="finance-page">
    <h1>{c.reconciliation}</h1><p className="finance-muted">{c.draft}</p>
    <nav aria-label={c.finance} className="finance-nav">{tabs.map(t =>
      <a key={t} href={"/backoffice/finance?view=" + t} aria-current={tab === t ? "page" : undefined}>{c[t]}</a>)}</nav>
    {tab !== "payouts" && <form className="fulfillment-search" action="/backoffice/finance"><input type="hidden" name="view" value={tab} />
        <label>{c.searchLabel}<input name="q" defaultValue={q} maxLength={160} /></label><button className="fulfillment-button">{c.search}</button></form>}
    {tab === "ledger" && <>
      <FinanceSummary summary={data.summary} schedule={data.schedule} locale={locale} />
      <h2>{c.ledger}</h2>{data.totalRows > data.rows.length && <p>{c.rowsShown(formatNumber(data.rows.length, locale), formatNumber(data.totalRows, locale))}</p>}
      <EarningsTable rows={data.rows} locale={locale} staff editable={editable} orderAccess={allows(principal, "orders.read")} />
    </>}
    {tab === "payments" && <PaymentTables data={data} locale={locale} editable={editable} />}
    {tab === "cod" && <CollectionTables data={data} locale={locale} editable={editable} />}
    {tab === "payouts" && <section className="finance-section"><h2>{c.payouts}</h2><p>{c.payoutHelp}</p>
      <FinanceSummary summary={data.summary} schedule={data.schedule} locale={locale} />
      {editable && <div className="finance-actions"><PreparePayout locale={locale} cutoff={data.schedule.latestCutoff} /></div>}
      <PayoutHistory runs={data.runs} locale={locale} staff editable={editable} />
    </section>}
  </section></AccessFrame>;
}

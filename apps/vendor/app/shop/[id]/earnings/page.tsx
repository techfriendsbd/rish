import { redirect } from "next/navigation";
import { getVerifiedVendorSession } from "@rish/core/auth";
import { vendorEarnings } from "@rish/core/finance";
import { financeCopy } from "@rish/core/finance/copy";
import { FinanceSummary, EarningsTable, PayoutHistory } from "@rish/core/finance/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { VendorError } from "@rish/core/vendor/contracts";
import { catalogCopy } from "@rish/core/catalog/copy";
import { uuidSchema } from "@rish/core/vendor/http";

export default async function Page({ params }: PageProps<"/shop/[id]/earnings">) {
  const [{ locale }, session, { id }] = await Promise.all([getPreferences(), getVerifiedVendorSession(), params]);
  if (!session) redirect("/verify-email");
  const c = financeCopy[locale];
  const data = uuidSchema.safeParse(id).success ? await vendorEarnings(session, id).catch(error => {
    if (error instanceof VendorError && error.code === "forbidden") return null;
    throw error;
  }) : null;
  return <section className="finance-page">
    <a href={"/vendor/shop/" + id} className="auth-link">{catalogCopy[locale].backShop}</a>
    <h1>{c.earnings}</h1>
    {data ? <><p>{data.shop.name}</p><p className="finance-muted">{c.draft}</p>
      <FinanceSummary summary={data.summary} schedule={data.schedule} locale={locale} />
      <h2>{c.ledger}</h2>{data.rows.length ? <EarningsTable rows={data.rows} locale={locale} /> : <p>{c.empty}</p>}
      <h2>{c.payouts}</h2><PayoutHistory runs={data.runs} locale={locale} /></> : <p>{catalogCopy[locale].forbidden}</p>}
  </section>;
}

import { redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows } from "@rish/core/backoffice/contracts";
import { getPreferences } from "@rish/core/server-preferences";
import { campaignWorkspace } from "@rish/core/marketplace";
import { formatDate } from "@rish/core/i18n";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";
import { marketplaceCopy } from "../components/MarketplaceCopy";
import { MarketplaceHistory } from "../components/MarketplaceHistory";
import { CampaignEditor } from "../components/CampaignEditor";

export default async function CampaignsPage({ searchParams }: PageProps<"/campaigns">) {
  const [{ locale }, principal, query] = await Promise.all([getPreferences(), getBackofficeSession(), searchParams]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "settings.read")) return <PermissionDenied locale={locale} />;
  const c = marketplaceCopy[locale], editable = allows(principal, "settings.manage");
  const data = await campaignWorkspace(await staffToken());
  const selected = data.rows.find(row => row.id === query.id) ?? null, now = new Date();
  return <AccessFrame locale={locale} principal={principal} current="campaigns"><section className="market-page"><h1>{c.campaigns}</h1><p>{c.campaignsHelp}</p>
    <section className="market-section"><div className="market-row-heading"><h2>{c.campaignSchedule}</h2>{editable && <a href="/backoffice/campaigns">{c.newCampaign}</a>}</div>
      {!data.rows.length && <p>{c.noCampaigns}</p>}<ul className="market-campaign-list">{data.rows.map(row => <li key={row.id}>
        <div><a href={`/backoffice/campaigns?id=${row.id}`} aria-current={selected?.id === row.id ? "page" : undefined}>{row.title[locale]}</a><p className="bo-muted">{c[row.kind]}{row.fixture && ` · ${c.fixture}`}</p></div>
        <div><strong>{c[!row.published ? "draft" : row.endsAt <= now ? "expired" : row.startsAt > now ? "scheduled" : "active"]}</strong><p className="bo-muted">{formatDate(row.startsAt, locale, { dateStyle: "medium", timeStyle: "short" })} – {formatDate(row.endsAt, locale, { dateStyle: "medium", timeStyle: "short" })}</p></div>
      </li>)}</ul>
    </section>
    {(selected || editable) && <CampaignEditor key={`${selected?.id}-${selected?.revision}`} initial={selected} products={data.products} locale={locale} editable={editable} />}
    <MarketplaceHistory locale={locale} entries={data.history.filter(row => !selected || row.targetId === selected.id).map(row => ({ ...row, at: row.occurredAt, reason: typeof row.after?.reason === "string" ? row.after.reason : undefined }))} />
  </section></AccessFrame>;
}

import { redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows } from "@rish/core/backoffice/contracts";
import { getPreferences } from "@rish/core/server-preferences";
import { settingsWorkspace } from "@rish/core/marketplace";
import { formatDate } from "@rish/core/i18n";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";
import { marketplaceCopy } from "../components/MarketplaceCopy";
import { SettingsForms } from "../components/SettingsForms";
import { MarketplaceHistory } from "../components/MarketplaceHistory";

const tabs = ["delivery", "settlement", "ranking", "history"] as const;
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const [{ locale }, principal, query] = await Promise.all([getPreferences(), getBackofficeSession(), searchParams]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "settings.read")) return <PermissionDenied locale={locale} />;
  const c = marketplaceCopy[locale], editable = allows(principal, "settings.manage");
  const tab = tabs.find(t => t === query.view) ?? "delivery";
  const data = await settingsWorkspace(await staffToken());
  return <AccessFrame principal={principal} locale={locale} current="settings"><section className="market-page">
    <h1>{c.settings}</h1><p>{c.draftPolicy}</p><p className="bo-muted">{c.effective} · {data.current.effectiveAt ? formatDate(data.current.effectiveAt, locale, { dateStyle: "medium", timeStyle: "short" }) : c.environment}</p>
    <nav className="finance-nav" aria-label={c.settings}>{tabs.map(t => <a key={t} href={`/backoffice/settings?view=${t}`} aria-current={tab === t ? "page" : undefined}>{c[t]}</a>)}</nav>
    {tab === "history" ? <MarketplaceHistory locale={locale} entries={data.history.map(e => ({ ...e, at: e.effectiveAt }))} /> :
      <SettingsForms key={`${data.current.id}-${tab}`} tab={tab} locale={locale} editable={editable} value={data.current.value} version={data.current.id} shops={data.shops} categories={data.categories.map(row => ({ id: row.id, name: row.name[locale] }))} />}
  </section></AccessFrame>;
}

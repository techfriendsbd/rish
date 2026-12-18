import { redirect } from "next/navigation";
import { getBackofficeSession } from "@rish/core/backoffice";
import { allows } from "@rish/core/backoffice/contracts";
import { staffCatalog } from "@rish/core/catalog";
import { catalogCopy } from "@rish/core/catalog/copy";
import { getPreferences } from "@rish/core/server-preferences";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";
import { Definitions } from "../components/CatalogDefinitions";
import { Moderation, ShopAccess } from "../components/CatalogModeration";

export default async function Page({ searchParams }: PageProps<"/catalog">) {
  const [{ locale }, principal, query] = await Promise.all([getPreferences(), getBackofficeSession(), searchParams]);
  if (!principal) redirect("/sign-in");
  if (!allows(principal, "catalog.read")) return <PermissionDenied locale={locale} />;
  const data = await staffCatalog();
  const editable = allows(principal, "catalog.moderate");
  const c = catalogCopy[locale];
  const view = query.view === "templates" || query.view === "shops" ? query.view : "moderation";
  return <AccessFrame locale={locale} principal={principal} current="catalog">
    <section className="catalog-page">
      <header><h1>{c.catalog}</h1></header>
      <nav className="catalog-nav" aria-label={c.catalog}>
        {(["moderation", "templates", "shops"] as const).map(tab => <a key={tab} href={"/backoffice/catalog?view=" + tab}
          aria-current={view === tab ? "page" : undefined}>{c[tab]}</a>)}
      </nav>
      {view === "templates" ? <Definitions data={data} locale={locale} editable={editable} /> :
        view === "shops" ? <ShopAccess data={data} locale={locale} editable={editable} /> : <Moderation data={data} locale={locale} editable={editable} />}
    </section>
  </AccessFrame>;
}

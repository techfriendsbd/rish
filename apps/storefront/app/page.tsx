import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ArrowRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { getPreferences } from "@rish/core/server-preferences";
import { catalogs } from "@rish/core/i18n";
import { storefrontCopy } from "@rish/core/storefront/copy";
import { readCampaignSchedule } from "@rish/core/storefront/campaigns";
import { storefrontHome } from "@rish/core/storefront/search";
import { readQuery, searchHref, type PageQuery } from "@rish/core/storefront/query";
import { ProductCards } from "./components/ProductCards";
import { CampaignContent } from "./components/CampaignContent";
import { readRecent, recentCookie } from "./components/recent";
import { StorefrontUnavailable } from "./components/StorefrontState";

export const metadata: Metadata = { alternates: { canonical: "https://rish.bd/" }, robots: { index: true, follow: true } };

export default async function Page({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const [{ locale }, raw, jar] = await Promise.all([getPreferences(), searchParams, cookies()]);
  const copy = storefrontCopy[locale];
  const { page } = readQuery(raw);
  const schedule = await readCampaignSchedule().catch(error => {
    console.error("Unable to load storefront campaigns", error instanceof Error ? error.name : "Unknown");
    return null;
  });
  const content = await storefrontHome(Number(page ?? 1), readRecent(jar.get(recentCookie)?.value),
    schedule?.campaigns.flatMap(campaign => campaign.productIds) ?? []).catch(error => {
    console.error("Unable to load storefront home", error instanceof Error ? error.name : "Unknown");
    return null;
  });
  return <div className="store-page store-home">
    <header className="store-welcome">
      <h1>{catalogs[locale].apps.storefront.heading}</h1>
      <p>{copy.homeIntro}</p>
      <Link href="/catalog" className="store-primary">{copy.browse}<ArrowRight size={18} aria-hidden /></Link>
    </header>
    {content && content.categories.length > 0 && <section className="store-section">
      <h2>{copy.browseCategories}</h2>
      <ul className="store-category-shortcuts">
        {content.categories.map(category => <li key={category.id}>
          <Link prefetch={false} href={searchHref("/catalog", { category: category.slug })}>{category.name[locale]} <ArrowRight size={16} aria-hidden /></Link>
        </li>)}
      </ul>
    </section>}
    {schedule ? <CampaignContent schedule={schedule} featured={content?.featured ?? []} locale={locale}
      area={content?.area[locale] ?? ""} compact /> : <StorefrontUnavailable locale={locale} campaigns />}
    {content ? <>
      {content.recent.length > 0 && <section className="store-section">
        <h2>{copy.recent}</h2>
        <ProductCards cards={content.recent} locale={locale} area={content.area[locale]} />
      </section>}
      <section className="store-section">
        <h2>{copy.popular}</h2>
        {content.popular.length > 0 ? <ProductCards cards={content.popular} locale={locale} area={content.area[locale]} /> :
          <p className="store-state">{copy.noProducts}</p>}
        {content.hasMore && <Link href={searchHref("/", { page: String(content.page + 1) })} scroll={false}
          prefetch={false} className="store-secondary store-load-more">{copy.loadMore}</Link>}
      </section>
    </> : <StorefrontUnavailable locale={locale} />}
    <section className="store-trust">
      <ShieldCheck size={24} aria-hidden />
      <div><h2>{copy.protection}</h2><p>{copy.protectionText}</p></div>
    </section>
  </div>;
}

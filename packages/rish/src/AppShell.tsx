import type { Metadata, Viewport } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import dayLogo from "./branding/logo-day.png";
import nightLogo from "./branding/logo-night.png";
import { catalogs, type AppId } from "./i18n";
import { PreferenceControls } from "./PreferenceControls";
import { getPreferences } from "./server-preferences";

const appPaths = { storefront: "/", vendor: "/vendor", backoffice: "/backoffice" };

export const shellViewport: Viewport = { viewportFit: "cover" };

export async function shellMetadata(app: AppId): Promise<Metadata> {
  const { locale } = await getPreferences();
  const copy = catalogs[locale].apps[app];
  return { title: `${copy.name} | Rish`, description: copy.description, robots: { index: false, follow: true } };
}

export async function AppShell({ app, children, headerAction, headerContent, navigation }: {
  app: AppId; children: ReactNode; headerAction?: ReactNode; headerContent?: ReactNode; navigation?: ReactNode }) {
  const { locale, theme } = await getPreferences();
  const copy = catalogs[locale];

  return (
    <html lang={locale} data-theme={theme}>
      <body data-app={app}>
        <a className="skip-link" href="#main">{copy.skip}</a>
        <header className="masthead">
          <div className="shell-width masthead-inner">
            <a className="brand" href={appPaths[app]}>
              <Image
                className="brand-logo"
                src={theme === "night" ? nightLogo : dayLogo}
                alt="Rish"
                lang="en"
                translate="no"
                width={48}
                height={48}
                loading="eager"
              />
              <span className="brand-context">{copy.apps[app].name}</span>
            </a>
            {headerContent}
            <div className="masthead-actions">
              {headerAction}
              <PreferenceControls locale={locale} theme={theme} />
            </div>
          </div>
          {navigation}
        </header>
        <main id="main" className="shell-width main" tabIndex={-1}>
          {children}
        </main>
        <footer className="shell-width shell-footer">
          <nav aria-label={copy.siteNavigation}>
            <a href={app === "storefront" ? appPaths.vendor : appPaths.storefront}>
              {copy.apps[app].link}
              <span className="link-arrow" aria-hidden="true" />
            </a>
          </nav>
        </footer>
      </body>
    </html>
  );
}

export async function ShellHome({ app }: { app: AppId }) {
  const { locale } = await getPreferences();
  const { heading, description } = catalogs[locale].apps[app];

  return (
    <section className="shell-intro">
      <h1>{heading}</h1>
      <p>{description}</p>
    </section>
  );
}

export async function ShellNotFound({ app }: { app: AppId }) {
  const { locale } = await getPreferences();
  const copy = catalogs[locale].notFound;

  return (
    <section className="shell-intro">
      <h1>{copy.title}</h1>
      <p>{copy.description}</p>
      <a className="recovery-link" href={appPaths[app]}>{copy.home}</a>
    </section>
  );
}

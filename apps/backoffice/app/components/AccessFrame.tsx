import type { ReactNode } from "react";
import type { Locale } from "@rish/core/i18n";
import { allows, type StaffAccess } from "@rish/core/backoffice/contracts";
import { catalogCopy } from "@rish/core/catalog/copy";
import { vendorCopy } from "@rish/core/vendor/copy";
import { financeCopy } from "@rish/core/finance/copy";
import { fulfillmentCopy } from "@rish/core/fulfillment/copy";
import { marketplaceCopy } from "./MarketplaceCopy";
import { staffCopy } from "./copy";
import { SignOutButton } from "./SignOutButton";

export function AccessFrame({ locale, principal, current, children }: {
  locale: Locale; principal: StaffAccess; current: "account" | "staff" | "audit" | "applications" | "vendors" | "catalog" | "orders" | "finance" | "settings" | "campaigns" | "reports"; children: ReactNode;
}) {
  const copy = staffCopy[locale];

  return <div className="bo-workspace">
    <div className="bo-session">
      <nav aria-label={copy.navigation} className="bo-nav">
        <a href="/backoffice" aria-current={current === "account" ? "page" : undefined}>{copy.account}</a>
        {allows(principal, "vendor.application.read") && <>
          <a href="/backoffice/applications" aria-current={current === "applications" ? "page" : undefined}>{vendorCopy[locale].queue}</a>
          <a href="/backoffice/vendors" aria-current={current === "vendors" ? "page" : undefined}>{vendorCopy[locale].directory}</a>
        </>}
        {allows(principal, "catalog.read") && <a href="/backoffice/catalog" aria-current={current === "catalog" ? "page" : undefined}>{catalogCopy[locale].catalog}</a>}
        {allows(principal, "orders.read") && <a href="/backoffice/orders" aria-current={current === "orders" ? "page" : undefined}>{fulfillmentCopy[locale].orders}</a>}
        {allows(principal, "finance.read") && <a href="/backoffice/finance" aria-current={current === "finance" ? "page" : undefined}>{financeCopy[locale].finance}</a>}
        {allows(principal, "settings.read") && <>
          <a href="/backoffice/settings" aria-current={current === "settings" ? "page" : undefined}>{marketplaceCopy[locale].settings}</a>
          <a href="/backoffice/campaigns" aria-current={current === "campaigns" ? "page" : undefined}>{marketplaceCopy[locale].campaigns}</a>
        </>}
        {(allows(principal, "orders.read") || allows(principal, "vendor.application.read")) && <a href="/backoffice/reports" aria-current={current === "reports" ? "page" : undefined}>{marketplaceCopy[locale].reports}</a>}
        {principal.superadmin && <>
          <a href="/backoffice/staff" aria-current={current === "staff" ? "page" : undefined}>{copy.staff}</a>
          <a href="/backoffice/audit" aria-current={current === "audit" ? "page" : undefined}>{copy.audit}</a>
        </>}
      </nav>
      <div className="bo-session-account">
        <span><bdi>{principal.email}</bdi></span>
        <SignOutButton locale={locale} />
      </div>
    </div>
    {children}
  </div>;
}

export function PermissionDenied({ locale }: { locale: Locale }) {
  const copy = staffCopy[locale];
  return <section className="shell-intro">
    <h1>{copy.restricted}</h1>
    <p>{copy.restrictedDetail}</p>
    <a className="auth-link" href="/backoffice">{copy.backToAccount}</a>
  </section>;
}

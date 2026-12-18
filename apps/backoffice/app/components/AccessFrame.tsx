import type { ReactNode } from "react";
import type { Locale } from "@rish/core/i18n";
import type { StaffAccess } from "@rish/core/backoffice/contracts";
import { staffCopy } from "./copy";
import { SignOutButton } from "./SignOutButton";

export function AccessFrame({ locale, principal, current, children }: {
  locale: Locale; principal: StaffAccess; current: "account" | "staff" | "audit"; children: ReactNode;
}) {
  const copy = staffCopy[locale];

  return <div className="bo-workspace">
    <div className="bo-session">
      <nav aria-label={copy.navigation} className="bo-nav">
        <a href="/backoffice" aria-current={current === "account" ? "page" : undefined}>{copy.account}</a>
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

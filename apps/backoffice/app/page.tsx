import { getBackofficeSession } from "@rish/core/backoffice";
import { getPreferences } from "@rish/core/server-preferences";
import { AuthScreen } from "@rish/core/auth/ui";
import { AccessFrame } from "./components/AccessFrame";
import { PasswordForm } from "./components/PasswordForm";
import { staffCopy } from "./components/copy";

export default async function Page() {
  const [{ locale }, principal] = await Promise.all([getPreferences(), getBackofficeSession()]);
  const copy = staffCopy[locale];
  if (!principal) return <AuthScreen title={copy.title} intro={copy.signInIntro}><PasswordForm locale={locale} /></AuthScreen>;
  return <AccessFrame locale={locale} principal={principal} current="account">
    <section className="bo-heading">
      <h1>{copy.account}</h1>
      <p>{principal.superadmin ? copy.superadmin : copy.active}</p>
    </section>
    <section className="bo-access-summary" aria-labelledby="permissions-title">
      <h2 id="permissions-title">{copy.permissionsTitle}</h2>
      {principal.superadmin ? <p>{copy.fullAccess}</p> : principal.permissions.length
        ? <ul>{principal.permissions.map(permission => <li key={permission}>{copy.permissions[permission]}</li>)}</ul>
        : <p>{copy.noPermissions}</p>}
    </section>
  </AccessFrame>;
}

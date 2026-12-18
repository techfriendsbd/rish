import { getAppSession } from "@rish/core/auth";
import { authCopy } from "@rish/core/auth/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { ShellHome } from "@rish/core/shell";

export default async function Page() {
  const [{ locale }, session] = await Promise.all([getPreferences(), getAppSession("customer")]);
  const copy = authCopy[locale];
  return (
    <>
      <ShellHome app="storefront" />
      <a className="recovery-link" href="/sign-in">{session ? copy.account : copy.signIn}</a>
    </>
  );
}

import Link from "next/link";
import { getAppSession } from "@rish/core/auth";
import { authCopy } from "@rish/core/auth/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { catalogCopy } from "@rish/core/catalog/copy";
import { ShellHome } from "@rish/core/shell";

export default async function Page() {
  const [{ locale }, session] = await Promise.all([getPreferences(), getAppSession("customer")]);
  const copy = authCopy[locale];
  return (
    <>
      <ShellHome app="storefront" />
      <div className="catalog-actions"><Link className="recovery-link" href="/catalog">{catalogCopy[locale].viewCatalog}</Link>
      <a className="recovery-link" href="/sign-in">{session ? copy.account : copy.signIn}</a></div>
    </>
  );
}

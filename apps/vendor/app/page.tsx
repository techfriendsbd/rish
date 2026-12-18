import { getVerifiedVendorSession } from "@rish/core/auth";
import { authCopy } from "@rish/core/auth/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { ShellHome } from "@rish/core/shell";

export default async function Page() {
  const [{ locale }, session] = await Promise.all([getPreferences(), getVerifiedVendorSession()]);
  const copy = authCopy[locale];
  return (
    <>
      <ShellHome app="vendor" />
      <a className="recovery-link" href={session ? "/vendor/become-a-vendor" : "/vendor/verify-email"}>
        {session ? copy.becomeVendor : copy.vendorTitle}
      </a>
    </>
  );
}

import { getVerifiedVendorSession } from "@rish/core/auth";
import { authCopy } from "@rish/core/auth/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { ownShop } from "@rish/core/vendor";
import { redirect } from "next/navigation";
import { ShellHome } from "@rish/core/shell";

export default async function Page() {
  const [{ locale }, session] = await Promise.all([getPreferences(), getVerifiedVendorSession()]);
  const shop = session ? await ownShop(session) : null;
  if (shop) redirect(shop.suspendedAt ? "/become-a-vendor" : "/shop/" + shop.id);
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

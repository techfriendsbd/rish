import { redirect } from "next/navigation";
import { getVerifiedVendorSession } from "@rish/core/auth";
import { emailDeliveryMode, pendingEmail } from "@rish/core/auth/email";
import { VerificationScreen } from "@rish/core/auth/ui";
import { getPreferences } from "@rish/core/server-preferences";
import { changeVendorEmail, sendVendorCode, verifyVendorCode } from "./actions";

export default async function VerifyEmail() {
  const [{ locale }, session] = await Promise.all([getPreferences(), getVerifiedVendorSession()]);
  if (session) redirect("/become-a-vendor");

  return (
    <VerificationScreen locale={locale} send={sendVendorCode} verify={verifyVendorCode}
      change={changeVendorEmail} pending={await pendingEmail("vendor")} delivery={emailDeliveryMode()} />
  );
}

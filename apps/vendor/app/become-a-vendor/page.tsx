import { redirect } from "next/navigation";
import { getVerifiedVendorSession, signOutApp } from "@rish/core/auth";
import { AccountScreen } from "@rish/core/auth/ui";
import { getPreferences } from "@rish/core/server-preferences";

async function signOutVendor() {
  "use server";
  await signOutApp("vendor");
  redirect("/verify-email");
}

export default async function BecomeAVendor() {
  const [{ locale }, session] = await Promise.all([getPreferences(), getVerifiedVendorSession()]);
  if (!session) redirect("/verify-email");
  return <AccountScreen locale={locale} email={session.email} signOut={signOutVendor} vendor />;
}

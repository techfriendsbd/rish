import { redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { allows } from "@rish/core/backoffice/contracts";
import { getPreferences } from "@rish/core/server-preferences";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";
import { VendorQueue } from "../components/VendorQueue";

export default async function Applications({ searchParams }: PageProps<"/applications">) {
  const [{ locale }, principal, query] = await Promise.all([getPreferences(), getBackofficeSession(), searchParams]);
  if (!principal) redirect("/sign-in");
  return <AccessFrame locale={locale} principal={principal} current="applications">
    {allows(principal, "vendor.application.read") ? <VendorQueue locale={locale} token={await staffToken()} query={query} /> :
      <PermissionDenied locale={locale} />}
  </AccessFrame>;
}

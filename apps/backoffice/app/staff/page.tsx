import { redirect } from "next/navigation";
import { getBackofficeSession, staffToken } from "@rish/core/backoffice";
import { listStaff } from "@rish/core/backoffice/staff";
import { getPreferences } from "@rish/core/server-preferences";
import { AccessFrame, PermissionDenied } from "../components/AccessFrame";
import { StaffManager } from "../components/StaffManager";

export default async function Staff() {
  const [{ locale }, principal] = await Promise.all([getPreferences(), getBackofficeSession()]);
  if (!principal) redirect("/sign-in");
  return <AccessFrame locale={locale} principal={principal} current="staff">
    {principal.superadmin ? <StaffManager locale={locale} staff={await listStaff(await staffToken())} /> : <PermissionDenied locale={locale} />}
  </AccessFrame>;
}

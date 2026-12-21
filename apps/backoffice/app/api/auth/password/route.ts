import { checkStaffMutation, setBackofficeSession, staffEndpoint, staffJson, staffRequestBody } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import { activateStaffPassword, completeStaffOtp, passwordAuthSchema, requestStaffOtp } from "@rish/core/backoffice/password-auth";
import { getPreferences } from "@rish/core/server-preferences";

export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request);
    const parsed = passwordAuthSchema.safeParse(await staffRequestBody(request));
    if (!parsed.success) throw new StaffError("invalid");
    const data = parsed.data;
    if (data.action === "activate") {
      await activateStaffPassword(data.invitation, data.password);
      return staffJson({ activated: true });
    }
    if (data.action === "password") {
      const { locale } = await getPreferences();
      return staffJson(await requestStaffOtp(data.email, data.password, locale));
    }
    const session = await completeStaffOtp(data.email, data.challenge, data.code);
    await setBackofficeSession(session);
    return staffJson({ token: session.token, expiresAt: session.expiresAt });
  });
}

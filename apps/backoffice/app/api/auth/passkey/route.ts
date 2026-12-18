import { checkStaffMutation, setBackofficeSession, staffEndpoint, staffJson, staffRequestBody } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import {
  authenticationOptions, completeAuthentication, completeRegistration, passkeyRequestSchema, registrationOptions
} from "@rish/core/backoffice/passkeys";

export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request);
    const parsed = passkeyRequestSchema.safeParse(await staffRequestBody(request));
    if (!parsed.success) throw new StaffError("invalid");
    const data = parsed.data;
    if (data.action === "register-options") return staffJson(await registrationOptions(data.invitation));
    if (data.action === "sign-in-options") return staffJson(await authenticationOptions());
    const session = data.action === "register"
      ? await completeRegistration(data.challengeId, data.response)
      : await completeAuthentication(data.challengeId, data.response);
    await setBackofficeSession(session);
    return staffJson({ token: session.token, expiresAt: session.expiresAt });
  });
}

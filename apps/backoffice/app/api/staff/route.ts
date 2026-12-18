import { checkStaffMutation, requireBackoffice, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { provisionSchema, StaffError } from "@rish/core/backoffice/contracts";
import { createStaff, invitationResult, listStaff } from "@rish/core/backoffice/staff";
import { getPreferences } from "@rish/core/server-preferences";

export async function GET(request: Request) {
  return staffEndpoint(async () => staffJson({ staff: await listStaff(await staffToken(request)) }));
}

export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    await requireBackoffice(request, "staff.manage");
    const parsed = provisionSchema.safeParse(await staffRequestBody(request));
    if (!parsed.success) throw new StaffError("invalid");
    const { locale } = await getPreferences();
    const result = await createStaff(await staffToken(request), parsed.data.email, parsed.data.permissions);
    return staffJson(await invitationResult(result, locale), 201);
  });
}

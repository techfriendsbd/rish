import { checkStaffMutation, requireBackoffice, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { staffChangeSchema, StaffError } from "@rish/core/backoffice/contracts";
import { changeStaff, invitationResult } from "@rish/core/backoffice/staff";
import { getPreferences } from "@rish/core/server-preferences";

export async function PATCH(request: Request, context: RouteContext<"/api/staff/[id]">) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    await requireBackoffice(request, "staff.manage");
    const { id } = await context.params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new StaffError("invalid");
    const parsed = staffChangeSchema.safeParse(await staffRequestBody(request));
    if (!parsed.success) throw new StaffError("invalid");
    const { locale } = await getPreferences();
    const result = await changeStaff(await staffToken(request), id, parsed.data);
    return staffJson(await invitationResult(result, locale));
  });
}

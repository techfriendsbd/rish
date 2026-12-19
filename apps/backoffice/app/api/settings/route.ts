import { settingsWorkspace, updateMarketplaceSettings } from "@rish/core/marketplace";
import { settingsChangeSchema } from "@rish/core/marketplace/contracts";
import { checkStaffMutation, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";

export async function GET(request: Request) {
  return staffEndpoint(async () => staffJson(await settingsWorkspace(await staffToken(request))));
}
export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    const data = settingsChangeSchema.safeParse(await staffRequestBody(request));
    if (!data.success) throw new StaffError("invalid");
    return staffJson(await updateMarketplaceSettings(await staffToken(request), data.data));
  });
}

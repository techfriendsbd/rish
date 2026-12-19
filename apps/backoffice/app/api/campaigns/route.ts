import { campaignWorkspace, saveCampaign } from "@rish/core/marketplace";
import { campaignChangeSchema } from "@rish/core/marketplace/contracts";
import { checkStaffMutation, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";

export async function GET(request: Request) {
  return staffEndpoint(async () => staffJson(await campaignWorkspace(await staffToken(request))));
}
export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    const data = campaignChangeSchema.safeParse(await staffRequestBody(request));
    if (!data.success) throw new StaffError("invalid");
    return staffJson(await saveCampaign(await staffToken(request), data.data));
  });
}

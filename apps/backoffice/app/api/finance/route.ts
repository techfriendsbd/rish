import { actOnFinance, staffFinance } from "@rish/core/finance";
import { financeActionSchema } from "@rish/core/finance/contracts";
import { checkStaffMutation, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";

export async function GET(request: Request) {
  return staffEndpoint(async () => staffJson(await staffFinance(await staffToken(request), new URL(request.url).searchParams.get("q") ?? "")));
}
export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    const parsed = financeActionSchema.safeParse(await staffRequestBody(request));
    if (!parsed.success) throw new StaffError("invalid");
    return staffJson(await actOnFinance(await staffToken(request), parsed.data));
  });
}

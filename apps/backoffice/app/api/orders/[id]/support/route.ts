import { actOnSupport } from "@rish/core/fulfillment";
import { supportActionSchema } from "@rish/core/fulfillment/contracts";
import { checkStaffMutation, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import { uuidSchema } from "@rish/core/vendor/http";

export async function POST(request: Request, context: RouteContext<"/api/orders/[id]/support">) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    const { id } = await context.params;
    const parsed = supportActionSchema.safeParse(await staffRequestBody(request));
    if (!uuidSchema.safeParse(id).success || !parsed.success) throw new StaffError("invalid");
    return staffJson(await actOnSupport(await staffToken(request), id, parsed.data));
  });
}

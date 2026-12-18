import { staffOrder } from "@rish/core/fulfillment";
import { staffEndpoint, staffJson, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import { uuidSchema } from "@rish/core/vendor/http";

export async function GET(request: Request, context: RouteContext<"/api/orders/[id]">) {
  return staffEndpoint(async () => {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) throw new StaffError("missing");
    return staffJson(await staffOrder(await staffToken(request), id));
  });
}

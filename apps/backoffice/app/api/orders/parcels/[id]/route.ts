import { actOnParcel } from "@rish/core/fulfillment";
import { parcelActionSchema } from "@rish/core/fulfillment/contracts";
import { checkStaffMutation, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import { VendorError } from "@rish/core/vendor/contracts";
import { uuidSchema } from "@rish/core/vendor/http";

export async function POST(request: Request, context: RouteContext<"/api/orders/parcels/[id]">) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    const { id } = await context.params;
    const parsed = parcelActionSchema.safeParse(await staffRequestBody(request));
    if (!uuidSchema.safeParse(id).success || !parsed.success) throw new StaffError("invalid");
    try { return staffJson(await actOnParcel({ type: "staff", token: await staffToken(request) }, id, parsed.data)); }
    catch (error) {
      if (error instanceof VendorError) throw new StaffError(error.code === "conflict" || error.code === "missing" || error.code === "forbidden" ? error.code : "invalid");
      throw error;
    }
  });
}

import { currentCartOwner } from "@rish/core/cart";
import { actOnParcel } from "@rish/core/fulfillment";
import { parcelActionSchema } from "@rish/core/fulfillment/contracts";
import { checkVendorMutation, readVendorJson, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request, context: RouteContext<"/api/orders/parcels/[id]">) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const owner = await currentCartOwner();
    if (!owner) return vendorJson({ error: "unauthorized" }, 401);
    const action = await readVendorJson(request, parcelActionSchema);
    return vendorJson(await actOnParcel({ type: "buyer", owner }, validId((await context.params).id), action));
  });
}

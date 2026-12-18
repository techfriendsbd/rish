import { actOnParcel } from "@rish/core/fulfillment";
import { parcelActionSchema } from "@rish/core/fulfillment/contracts";
import { checkVendorMutation, readVendorJson, requireApplicant, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request, context: RouteContext<"/api/shops/[id]/parcels/[parcelId]">) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const { id, parcelId } = await context.params;
    const session = await requireApplicant();
    const action = await readVendorJson(request, parcelActionSchema);
    return vendorJson(await actOnParcel({ type: "vendor", session, shopId: validId(id) }, validId(parcelId), action));
  });
}

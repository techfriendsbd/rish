import { vendorParcels } from "@rish/core/fulfillment";
import { requireApplicant, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET(_request: Request, context: RouteContext<"/api/shops/[id]/parcels">) {
  return vendorEndpoint(async () => vendorJson(await vendorParcels(await requireApplicant(), validId((await context.params).id))));
}

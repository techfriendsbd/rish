import { vendorEarnings } from "@rish/core/finance";
import { requireApplicant, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET(_request: Request, context: RouteContext<"/api/shops/[id]/earnings">) {
  return vendorEndpoint(async () => vendorJson(await vendorEarnings(await requireApplicant(), validId((await context.params).id))));
}

import { requireShop, updateShop } from "@rish/core/vendor";
import { shopSchema } from "@rish/core/vendor/contracts";
import { checkVendorMutation, readVendorJson, requireApplicant, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET(_request: Request, { params }: RouteContext<"/api/shops/[id]">) {
  return vendorEndpoint(async () => vendorJson({ shop: await requireShop(await requireApplicant(), validId((await params).id)) }));
}

export async function PUT(request: Request, { params }: RouteContext<"/api/shops/[id]">) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    checkVendorMutation(request);
    await updateShop(session, validId((await params).id), await readVendorJson(request, shopSchema));
    return vendorJson({ saved: true });
  });
}

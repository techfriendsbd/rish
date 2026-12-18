import { vendorCatalog, writeOffer } from "@rish/core/catalog";
import { offerWriteSchema } from "@rish/core/catalog/contracts";
import { checkVendorMutation, requireApplicant, readVendorJson, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET(_request: Request, { params }: RouteContext<"/api/shops/[id]/offers">) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    return vendorJson(await vendorCatalog(session, validId((await params).id)));
  });
}

export async function POST(request: Request, { params }: RouteContext<"/api/shops/[id]/offers">) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const session = await requireApplicant();
    return vendorJson(await writeOffer(session, validId((await params).id), await readVendorJson(request, offerWriteSchema)));
  });
}

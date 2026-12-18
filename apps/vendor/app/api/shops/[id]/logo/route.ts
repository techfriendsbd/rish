import { requireShop, shopLogo, updateLogo } from "@rish/core/vendor";
import { checkVendorMutation, privateFile, readUpload, requireApplicant, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET(_request: Request, { params }: RouteContext<"/api/shops/[id]/logo">) {
  return vendorEndpoint(async () => privateFile(await shopLogo(await requireApplicant(), validId((await params).id)), true));
}

export async function PUT(request: Request, { params }: RouteContext<"/api/shops/[id]/logo">) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    checkVendorMutation(request);
    const id = validId((await params).id);
    await requireShop(session, id);
    await updateLogo(session, id, await readUpload(request, true));
    return vendorJson({ saved: true });
  });
}

export async function DELETE(request: Request, { params }: RouteContext<"/api/shops/[id]/logo">) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    checkVendorMutation(request);
    await updateLogo(session, validId((await params).id), null);
    return vendorJson({ saved: true });
  });
}

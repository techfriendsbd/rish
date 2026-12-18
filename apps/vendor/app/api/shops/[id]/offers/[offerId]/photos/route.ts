import { changeOfferPhoto } from "@rish/core/catalog";
import { checkVendorMutation, requireApplicant, readUpload, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
export async function POST(request: Request, { params }: RouteContext<"/api/shops/[id]/offers/[offerId]/photos">) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const session = await requireApplicant();
    const { id, offerId } = await params;
    await changeOfferPhoto(session, validId(id), validId(offerId), { file: await readUpload(request, true) });
    return vendorJson({ ok: true }, 201);
  });
}

import { changeOfferPhoto } from "@rish/core/catalog";
import { checkVendorMutation, requireApplicant, validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
export async function DELETE(request: Request, { params }: RouteContext<"/api/shops/[id]/offers/[offerId]/photos/[photoId]">) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const session = await requireApplicant();
    const { id, offerId, photoId } = await params;
    await changeOfferPhoto(session, validId(id), validId(offerId), { photoId: validId(photoId) });
    return vendorJson({ ok: true });
  });
}

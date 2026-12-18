import { vendorOfferPhoto } from "@rish/core/catalog";
import { requireApplicant, privateFile, validId, vendorEndpoint } from "@rish/core/vendor/http";
export async function GET(_request: Request, { params }: RouteContext<"/api/shops/[id]/photos/[photoId]">) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    const { id, photoId } = await params;
    return privateFile(await vendorOfferPhoto(session, validId(id), validId(photoId)), true);
  });
}

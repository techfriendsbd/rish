import { publicOfferPhoto } from "@rish/core/catalog";
import { privateFile, validId, vendorEndpoint } from "@rish/core/vendor/http";
export async function GET(_request: Request, { params }: RouteContext<"/api/catalog/photos/[id]">) {
  return vendorEndpoint(async () => privateFile(await publicOfferPhoto(validId((await params).id)), true));
}

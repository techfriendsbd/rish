import { publicCatalog } from "@rish/core/catalog";
import { validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
import { VendorError } from "@rish/core/vendor/contracts";

export async function GET(_request: Request, { params }: RouteContext<"/api/catalog/[id]">) {
  return vendorEndpoint(async () => {
    const rows = await publicCatalog(validId((await params).id));
    if (!rows.length) throw new VendorError("missing");
    return vendorJson(rows);
  });
}

import { readProductDetail } from "@rish/core/storefront/detail";
import { publicCatalog } from "@rish/core/catalog";
import { validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
import { VendorError } from "@rish/core/vendor/contracts";

export async function GET(request: Request, { params }: RouteContext<"/api/catalog/[id]">) {
  return vendorEndpoint(async () => {
    const id = validId((await params).id);
    const query = new URL(request.url).searchParams;
    if (query.get("detail") === "1") {
      const detail = await readProductDetail(id, query.get("area") ?? undefined);
      if (!detail) throw new VendorError("missing");
      return vendorJson(detail);
    }
    const rows = await publicCatalog(id);
    if (!rows.length) throw new VendorError("missing");
    return vendorJson(rows);
  });
}

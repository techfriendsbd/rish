import { currentCartOwner } from "@rish/core/cart";
import { placementSchema } from "@rish/core/checkout/contracts";
import { placeCheckout } from "@rish/core/checkout";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

import { getPreferences } from "@rish/core/server-preferences";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const { quoteId } = await readVendorJson(request, placementSchema);
    const owner = await currentCartOwner();
    if (!owner) return vendorJson({ error: "unauthorized" }, 401);
    const result = await placeCheckout(owner, quoteId, (await getPreferences()).locale);
    return vendorJson(result, "error" in result ? 409 : 200);
  });
}

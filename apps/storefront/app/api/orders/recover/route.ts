import { currentCartOwner } from "@rish/core/cart";
import { recoverOrder, recoverySchema } from "@rish/core/fulfillment/recovery";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
import { getPreferences } from "@rish/core/server-preferences";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const input = await readVendorJson(request, recoverySchema);
    const owner = await currentCartOwner(true);
    if (!owner) return vendorJson({ error: "unavailable" }, 503);
    const result = await recoverOrder(owner, input, (await getPreferences()).locale);
    return vendorJson(result, "error" in result ? result.error === "rateLimited" ? 429 : 400 : 200);
  });
}

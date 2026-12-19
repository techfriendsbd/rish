import { monitoredResponse } from "@rish/core/observability";
import { currentCartOwner } from "@rish/core/cart";
import { getAppSession } from "@rish/core/auth";
import { checkoutRequestSchema } from "@rish/core/checkout/contracts";
import { issueCheckoutQuote } from "@rish/core/checkout";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request) {
  return monitoredResponse("checkout.quote", () => vendorEndpoint(async () => {
    checkVendorMutation(request);
    const input = await readVendorJson(request, checkoutRequestSchema);
    const owner = await currentCartOwner(true);
    if (!owner) return vendorJson({ error: "unavailable" }, 503);
    const session = await getAppSession("customer");
    if (session?.email) input.address.email = session.email;
    return vendorJson(await issueCheckoutQuote(owner, input));
  }));
}

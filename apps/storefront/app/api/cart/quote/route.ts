import { freshCartQuote } from "@rish/core/cart";
import { quoteInput } from "@rish/core/cart/contracts";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    return vendorJson(await freshCartQuote(await readVendorJson(request, quoteInput)));
  });
}

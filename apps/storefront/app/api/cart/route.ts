import { currentCartOwner, updateCurrentCart } from "@rish/core/cart";
import { cartMutation } from "@rish/core/cart/contracts";
import { getCart } from "@rish/core/cart/service";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET() {
  return vendorEndpoint(async () => vendorJson(await getCart(await currentCartOwner())));
}

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const result = await updateCurrentCart(await readVendorJson(request, cartMutation));
    return vendorJson(result, result.error === "unavailable" ? 503 : result.error ? 409 : 200);
  });
}

import { currentCartOwner } from "@rish/core/cart";
import { buyerOrders } from "@rish/core/fulfillment";
import { vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET() {
  return vendorEndpoint(async () => {
    const owner = await currentCartOwner();
    return vendorJson(owner ? await buyerOrders(owner) : []);
  });
}

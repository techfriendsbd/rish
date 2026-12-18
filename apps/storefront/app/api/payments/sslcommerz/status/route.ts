import { paymentOrderSchema } from "@rish/core/checkout/contracts";
import { currentCartOwner } from "@rish/core/cart";
import { checkPayment } from "@rish/core/payments";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const { orderId } = await readVendorJson(request, paymentOrderSchema);
    const owner = await currentCartOwner();
    if (!owner) return vendorJson({ error: "unauthorized" }, 401);
    const result = await checkPayment(owner, orderId);
    return result ? vendorJson({ outcome: result.outcome }) : vendorJson({ error: "missing" }, 404);
  });
}

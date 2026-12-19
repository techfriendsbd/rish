import { monitoredResponse } from "@rish/core/observability";
import { paymentOrderSchema } from "@rish/core/checkout/contracts";
import { currentCartOwner } from "@rish/core/cart";
import { startPayment } from "@rish/core/payments";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request) {
  return monitoredResponse("payment.start", () => vendorEndpoint(async () => {
    checkVendorMutation(request);
    const { orderId } = await readVendorJson(request, paymentOrderSchema);
    const owner = await currentCartOwner();
    if (!owner) return vendorJson({ error: "unauthorized" }, 401);
    const result = await startPayment(owner, orderId);
    return vendorJson(result, "error" in result ? result.error === "missing" ? 404 : 409 : 200);
  }));
}

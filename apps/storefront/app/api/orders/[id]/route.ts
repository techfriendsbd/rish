import { currentCartOwner } from "@rish/core/cart";
import { readOrder } from "@rish/core/checkout";
import { buyerParcels } from "@rish/core/fulfillment";
import { validId, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function GET(_request: Request, context: RouteContext<"/api/orders/[id]">) {
  return vendorEndpoint(async () => {
    const owner = await currentCartOwner();
    if (!owner) return vendorJson({ error: "unauthorized" }, 401);
    const id = validId((await context.params).id);
    const result = await readOrder(owner, id);
    if (!result) return vendorJson({ error: "missing" }, 404);
    const { order } = result;
    return vendorJson({ id, status: order.status, totalPoisha: order.totalPoisha, paymentMethod: order.paymentMethod,
      createdAt: order.createdAt, parcels: await buyerParcels(owner, id) });
  });
}

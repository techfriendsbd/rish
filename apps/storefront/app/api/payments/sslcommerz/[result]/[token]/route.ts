import { notification } from "../../notification";
import { placementSchema } from "@rish/core/checkout/contracts";
import { vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request, context: RouteContext<"/api/payments/sslcommerz/[result]/[token]">) {
  const { result, token } = await context.params;
  if ((result !== "success" && result !== "fail" && result !== "cancel") || !placementSchema.safeParse({ quoteId: token }).success)
    return vendorJson({ error: "invalid" }, 400);
  return notification(request, result, token);
}

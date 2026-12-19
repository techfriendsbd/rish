import { recordCommerceOutcome } from "@rish/core/observability";
import { handlePaymentNotification } from "@rish/core/payments";
import { vendorJson } from "@rish/core/vendor/http";

function browserReturn(path: string) {
  const origin = process.env.RISH_AUTH_ORIGIN;
  return new Response(null, { status: 303, headers: { Location: origin ? new URL(path, origin).href : path, "Cache-Control": "no-store" } });
}

export async function notification(request: Request, result: "success" | "fail" | "cancel" | "ipn", token?: string) {
  // SSLCommerz posts URL-encoded form data. No shopper cookie or Origin is required for IPN.
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get("content-type") ?? "")) return vendorJson({ error: "invalid" }, 400);
  const reader = request.body?.getReader();
  if (!reader) return vendorJson({ error: "invalid" }, 400);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 32_768) { await reader.cancel(); return vendorJson({ error: "invalid" }, 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const fields = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
  const reference = fields.get("tran_id") ?? "";
  const validationId = fields.get("val_id") || undefined;
  if (!/^[A-Za-z0-9_-]{1,30}$/.test(reference) || (validationId && !/^[A-Za-z0-9_-]{1,50}$/.test(validationId)) ||
      fields.getAll("tran_id").length !== 1 || fields.getAll("val_id").length > 1) return vendorJson({ error: "invalid" }, 400);
  try {
    const response = await handlePaymentNotification({ reference, validationId, token, result });
    if (["failed", "cancelled", "exception"].includes(response.outcome)) await recordCommerceOutcome("payment.notification", response.outcome, response.outcome === "exception" || response.outcome === "failed");
    if (result === "ipn") return vendorJson({ received: true });
    const path = response.orderId ? `/checkout/orders/${response.orderId}` : "/checkout";
    return browserReturn(path);
  } catch {
    await recordCommerceOutcome("payment.notification", "unavailable", true);
    // Return 503 to IPN so an interrupted validation can be retried. For browser
    // returns, preserve the owner's status page when the callback token resolves.
    if (result !== "ipn" && token) {
      const { paymentReturnOrder } = await import("@rish/core/payments");
      const orderId = await paymentReturnOrder(token);
      if (orderId) return browserReturn(`/checkout/orders/${orderId}`);
    }
    return vendorJson({ error: "unavailable" }, 503);
  }
}

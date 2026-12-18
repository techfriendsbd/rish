import { createHmac } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@rish/db";
import { orders, orderAccess } from "@rish/db/order-schema";
import { identityEmailSchema } from "../auth/contracts";
import { createEmailChallenge, consumeEmailChallenge, retireEmailChallenge } from "../auth/email-challenge";
import { deliverEmailNotice, emailDeliveryMode } from "../auth/email-delivery";
import { signingKey } from "../auth/tokens";
import type { CartOwner } from "../cart/service";
import type { Locale } from "../i18n";
import { ownerKey } from "./access";

export const recoverySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), orderId: z.uuid(), email: identityEmailSchema }).strict(),
  z.object({ action: z.literal("verify"), orderId: z.uuid(), token: z.string().length(43), code: z.string().trim()
    .transform(value => value.replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6))).pipe(z.string().regex(/^\d{6}$/)) }).strict()
]);
function recoveryKey(owner: CartOwner, orderId: string) {
  const key = signingKey("email-code");
  return key && createHmac("sha256", key).update(JSON.stringify(["guest-order-recovery", ownerKey(owner), orderId])).digest();
}
function guestOrder(orderId: string, email: string) {
  return and(eq(orders.id, orderId), eq(orders.status, "placed"), sql`${orders.ownerKey} like 'guest:%'`,
    sql`lower(${orders.address}->>'email') = ${email}`);
}

export async function recoverOrder(owner: CartOwner, input: z.infer<typeof recoverySchema>, locale: Locale) {
  const key = recoveryKey(owner, input.orderId);
  if (!key) return { error: "unavailable" };
  if (input.action === "send") {
    const mode = emailDeliveryMode();
    if (!mode) return { error: "unavailable" };
    // Share the existing address and provider quotas, even for unmatched requests.
    const challenge = await createEmailChallenge("customer", input.email, key);
    if (!challenge) return { error: "rateLimited" };
    const [order] = await getDatabase().select({ id: orders.id }).from(orders).where(guestOrder(input.orderId, input.email));
    if (order) {
      const notice = locale === "bn" ? {
        subject: "রিশ গেস্ট অর্ডার যাচাই কোড", text: `আপনার অর্ডার যাচাই কোড: ${challenge.code}\nকোডটি ১০ মিনিটের মধ্যে একবার ব্যবহার করা যাবে।`
      } : { subject: "Rish guest order recovery code", text: `Your order recovery code is ${challenge.code}. It expires in 10 minutes and can be used once.` };
      if (!await deliverEmailNotice(mode, input.email, notice)) {
        await retireEmailChallenge("customer", challenge.token);
        return { error: "delivery" };
      }
    }
    return { token: challenge.token, developmentCode: mode === "development" && order ? challenge.code : undefined };
  }
  const result = await consumeEmailChallenge("customer", input.token, input.code, key, async (tx, email) => {
    const [order] = await tx.select({ id: orders.id }).from(orders).where(guestOrder(input.orderId, email)).for("update");
    if (!order) return false;
    await tx.insert(orderAccess).values({ orderId: order.id, ownerKey: ownerKey(owner) }).onConflictDoNothing();
    return true;
  });
  return result.status === "verified" && result.result ? { orderId: input.orderId } : { error: "invalid" };
}

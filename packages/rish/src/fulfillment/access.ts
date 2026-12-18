import { eq, and, or, sql } from "drizzle-orm";
import { orders, orderAccess } from "@rish/db/order-schema";
import type { CartOwner } from "../cart/service";

export const ownerKey = (owner: CartOwner) => "accountId" in owner ? "account:" + owner.accountId : "guest:" + owner.guest.id;

export function buyerOrderCondition(owner: CartOwner) {
  const key = ownerKey(owner);
  return or(eq(orders.ownerKey, key), and(eq(orders.status, "placed"), sql`exists (
    select 1 from ${orderAccess} where ${orderAccess.orderId} = ${orders.id} and ${orderAccess.ownerKey} = ${key}
  )`));
}

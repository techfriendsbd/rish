import { createHash } from "node:crypto";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { carts } from "@rish/db/cart-schema";
import { orders, paymentAttempts, paymentExceptions, stockReservations, subOrders } from "@rish/db/order-schema";
import type { IdentityTransaction } from "../auth/identity-store";
import type { CartOwner } from "../cart/service";
import { gatewayReference, parsePoisha, sandboxGateway, storedReference, successful, type PaymentGateway, type Validation } from "./sslcommerz";

type Attempt = typeof paymentAttempts.$inferSelect;
type Order = typeof orders.$inferSelect;
const ownerKey = (owner: CartOwner) => "accountId" in owner ? `account:${owner.accountId}` : `guest:${owner.guest.id}`;

export async function startPayment(owner: CartOwner, orderId: string, gateway?: PaymentGateway) {
  return getDatabase().transaction(async tx => {
    // Serialize session creation per order, without holding the catalog lock during HTTP.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orderId}, 0))`);
    const [row] = await tx.select({ order: orders, attempt: paymentAttempts }).from(orders)
      .innerJoin(paymentAttempts, eq(paymentAttempts.orderId, orders.id))
      .where(and(eq(orders.id, orderId), eq(orders.ownerKey, ownerKey(owner))));
    if (!row) return { error: "missing" as const };
    const { order, attempt } = row;
    if (order.status !== "pending_payment" || attempt.status !== "pending" || !order.holdExpiresAt || order.holdExpiresAt <= new Date())
      return { error: "closed" as const };
    if (attempt.sessionUrl) return { url: attempt.sessionUrl };
    const session = await (gateway ?? sandboxGateway()).createSession({
      reference: attempt.reference, callbackToken: attempt.id, amountPoisha: attempt.amountPoisha,
      currency: attempt.currency, method: attempt.method, address: order.address
    });
    const [updated] = await tx.update(paymentAttempts).set({ sessionUrl: session.url, sessionKey: session.sessionKey })
      .where(and(eq(paymentAttempts.id, attempt.id), eq(paymentAttempts.status, "pending"))).returning({ id: paymentAttempts.id });
    if (!updated || order.holdExpiresAt <= new Date()) return { error: "closed" as const };
    return { url: session.url };
  });
}

async function recordException(tx: IdentityTransaction, reason: string, reference: string, attempt: Attempt | undefined, validationId?: string, validation?: Validation) {
  const observation = {
    status: validation?.status, reference: validation?.tran_id,
    amountPoisha: validation?.amount === undefined ? undefined : parsePoisha(validation.amount),
    currency: validation?.currency, bankTransactionId: validation?.bank_tran_id
  };
  const fingerprint = createHash("sha256").update(JSON.stringify([reason, reference, validationId, observation])).digest("hex");
  const inserted = await tx.insert(paymentExceptions).values({ attemptId: attempt?.id, reason, reference, validationId, observation, fingerprint })
    .onConflictDoNothing().returning({ id: paymentExceptions.id });
  if (inserted.length) console.warn("SSLCommerz reconciliation exception", { reason, exceptionId: inserted[0].id });
}

async function clearPurchasedLines(tx: IdentityTransaction, order: Order) {
  if (order.source !== "cart" || order.ownerKey.startsWith("deleted:")) return;
  const condition = order.ownerKey.startsWith("guest:") ? eq(carts.guestId, order.ownerKey.slice(6)) : eq(carts.accountId, order.ownerKey.slice(8));
  const [cart] = await tx.select().from(carts).where(and(condition, isNull(carts.mergedAt))).for("update");
  if (!cart) return;
  const purchased = await tx.select({ lines: subOrders.lines }).from(subOrders).where(eq(subOrders.orderId, order.id));
  const quantities = new Map(purchased.flatMap(parcel => parcel.lines.map(line => [line.offerId, line.quantity] as const)));
  const lines = cart.lines.map(line => ({ ...line, quantity: line.quantity - (quantities.get(line.offerId) ?? 0) })).filter(line => line.quantity > 0);
  const vouchers = cart.options.vouchers?.filter(code => !order.vouchers.includes(code));
  await tx.update(carts).set({ lines, options: { ...cart.options, vouchers }, mergeNotice: cart.mergeNotice.filter(line => !quantities.has(line.offerId)) }).where(eq(carts.id, cart.id));
}

export type PaymentNotification = { reference: string; validationId?: string; token?: string; result: "success" | "fail" | "cancel" | "ipn" };

export async function handlePaymentNotification(notification: PaymentNotification, gateway?: PaymentGateway) {
  const reference = storedReference(notification.reference);
  const db = getDatabase();
  const [identified] = await db.select().from(paymentAttempts).where(notification.token ? eq(paymentAttempts.id, notification.token) : reference ? eq(paymentAttempts.reference, reference) : sql`false`);
  const adapter = gateway ?? sandboxGateway();
  let validation: Validation | undefined;
  let validationId = notification.validationId;
  if (validationId) {
    validation = await adapter.validate(validationId);
  } else if (identified) {
    // The authenticated inquiry covers browser/IPN failure or cancellation arriving
    // before a successful notification. A successful inquiry still needs validation.
    const transactions = await adapter.lookup(identified.reference);
    const success = transactions.find(row => successful(row.status) && row.val_id);
    if (success?.val_id) {
      validationId = success.val_id;
      validation = await adapter.validate(validationId);
    } else if (notification.result === "ipn") {
      validation = transactions.find(row => row.tran_id === notification.reference && ["FAILED", "CANCELLED"].includes(row.status));
    }
  }
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(921704)`);
    const [attempt] = identified ? await tx.select().from(paymentAttempts).where(eq(paymentAttempts.id, identified.id)) : [];
    const [order] = attempt ? await tx.select().from(orders).where(eq(orders.id, attempt.orderId)) : [];
    const orderId = order?.id;
    const exception = async (reason: string) => {
      await recordException(tx, reason, notification.reference, attempt, validationId, validation);
      return { orderId, outcome: "exception" as const };
    };
    if (!attempt || !order || attempt.reference !== reference) return exception("reference_mismatch");
    if (validation && successful(validation.status)) {
      if (!validationId || validation.val_id !== validationId || validation.tran_id !== gatewayReference(attempt.reference)) return exception("reference_mismatch");
      if (validation.amount === undefined || parsePoisha(validation.amount) !== attempt.amountPoisha || attempt.amountPoisha !== order.totalPoisha)
        return exception("amount_mismatch");
      if (validation.currency !== attempt.currency || attempt.currency !== order.currency ||
          (validation.currency_type !== undefined && validation.currency_type !== attempt.currency) ||
          (validation.currency_amount !== undefined && parsePoisha(validation.currency_amount) !== attempt.amountPoisha)) return exception("currency_mismatch");
      if (!validation.bank_tran_id) return exception("missing_bank_reference");
      if (attempt.status === "paid") return attempt.validationId === validationId && attempt.bankTransactionId === validation.bank_tran_id ?
        { orderId, outcome: "paid" as const } : exception("duplicate_transaction");
      if (String(validation.risk_level) !== "0") return exception("risk_review");
      const [other] = await tx.select({ id: paymentAttempts.id }).from(paymentAttempts).where(or(eq(paymentAttempts.validationId, validationId), eq(paymentAttempts.bankTransactionId, validation.bank_tran_id)));
      if (other) return exception("duplicate_transaction");
      if (attempt.status !== "pending" || order.status !== "pending_payment" || !order.holdExpiresAt || order.holdExpiresAt <= new Date()) {
        if (order.status === "pending_payment" && order.holdExpiresAt && order.holdExpiresAt <= new Date())
          await tx.execute(sql`select rish_order.release_holds(array[${order.id}::uuid])`);
        return exception("late_payment");
      }
      const reservations = await tx.select().from(stockReservations).where(eq(stockReservations.orderId, order.id));
      if (!reservations.length || reservations.some(row => row.status !== "held")) return exception("reservation_mismatch");
      await tx.update(paymentAttempts).set({ status: "paid", validatedAt: new Date(), validationId, bankTransactionId: validation.bank_tran_id, gatewayMethod: validation.card_type })
        .where(eq(paymentAttempts.id, attempt.id));
      await tx.update(stockReservations).set({ status: "committed" }).where(eq(stockReservations.orderId, order.id));
      await tx.update(subOrders).set({ status: "placed" }).where(eq(subOrders.orderId, order.id));
      await tx.update(orders).set({ status: "placed" }).where(eq(orders.id, order.id));
      await clearPurchasedLines(tx, order);
      return { orderId, outcome: "paid" as const };
    }
    if (attempt.status === "paid") return { orderId, outcome: "paid" as const };
    if (validationId && validation?.tran_id !== notification.reference) return exception("reference_mismatch");
    if (validationId && validation?.status !== "FAILED" && validation?.status !== "CANCELLED") return exception("validation_unsuccessful");
    const negative = (notification.token && notification.result === "fail") || validation?.status === "FAILED" ? "failed" :
      (notification.token && notification.result === "cancel") || validation?.status === "CANCELLED" ? "cancelled" : null;
    if (negative && attempt.status === "pending" && order.status === "pending_payment") {
      await tx.update(paymentAttempts).set({ status: negative }).where(eq(paymentAttempts.id, attempt.id));
      await tx.execute(sql`select rish_order.release_holds(array[${order.id}::uuid])`);
      return { orderId, outcome: negative };
    }
    return { orderId, outcome: attempt.status };
  });
}

export async function paymentReturnOrder(token: string) {
  const [attempt] = await getDatabase().select({ orderId: paymentAttempts.orderId }).from(paymentAttempts).where(eq(paymentAttempts.id, token));
  return attempt?.orderId;
}

export async function checkPayment(owner: CartOwner, orderId: string) {
  const [row] = await getDatabase().select({ attempt: paymentAttempts }).from(orders)
    .innerJoin(paymentAttempts, eq(paymentAttempts.orderId, orders.id))
    .where(and(eq(orders.id, orderId), eq(orders.ownerKey, ownerKey(owner))));
  if (!row) return null;
  return handlePaymentNotification({ reference: gatewayReference(row.attempt.reference), result: "ipn" });
}

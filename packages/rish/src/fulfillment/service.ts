import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { orders, subOrders, parcelEvents, parcelRefunds, purchaseReviews, fulfillmentNotices, paymentAttempts, stockReservations, supportCases, supportEvents } from "@rish/db/order-schema";
import { inventory, offers } from "@rish/db/catalog-schema";
import { productDiscovery, shopPerformance } from "@rish/db/storefront-schema";
import { staffAccounts } from "@rish/db/backoffice-schema";
import type { IdentityTransaction } from "../auth/identity-store";
import type { CartOwner } from "../cart/service";
import { requireShop, type Applicant } from "../vendor/service";
import { VendorError } from "../vendor/contracts";
import { requireStaff } from "../backoffice/session";
import { allows, StaffError, superadminEmail } from "../backoffice/contracts";
import { recordStaffAudit } from "../backoffice/audit";
import { buyerOrderCondition, ownerKey } from "./access";
import { canReturn, canReview, manualCourier, transitions, type CourierAdapter, type ParcelAction, type SupportAction } from "./contracts";
import { fulfillmentCopy } from "./copy";

type Parcel = typeof subOrders.$inferSelect;
type Actor = { type: "buyer"; owner: CartOwner } | { type: "vendor"; session: Applicant; shopId: string } | { type: "staff"; token?: string };
const vendorActions = ["confirm", "pack", "ship", "deliver", "approve_return", "decline_return", "receive_return"];
const buyerActions = ["cancel", "request_return", "review"];
const staffActions = ["cancel", "exception", "clear_exception", "deliver", "approve_return", "decline_return", "receive_return"];
const financeActions = ["approve_refund", "record_refund"];

export async function buyerOrders(owner: CartOwner) {
  return getDatabase().select({ id: orders.id, status: orders.status, totalPoisha: orders.totalPoisha, createdAt: orders.createdAt })
    .from(orders).where(buyerOrderCondition(owner)).orderBy(desc(orders.createdAt)).limit(100);
}

async function parcelDetails(parcels: Parcel[], internal = false) {
  const db = getDatabase();
  const ids = parcels.map(p => p.id);
  if (!ids.length) return [];
  const [events, refunds, reviews, placements] = await Promise.all([
    db.select().from(parcelEvents).where(inArray(parcelEvents.parcelId, ids)).orderBy(desc(parcelEvents.createdAt), desc(parcelEvents.id)),
    db.select().from(parcelRefunds).where(inArray(parcelRefunds.parcelId, ids)),
    db.select({ parcelId: purchaseReviews.parcelId, offerId: purchaseReviews.offerId }).from(purchaseReviews).where(inArray(purchaseReviews.parcelId, ids)),
    db.select({ id: orders.id, createdAt: orders.createdAt, validatedAt: paymentAttempts.validatedAt }).from(orders).leftJoin(paymentAttempts, eq(paymentAttempts.orderId, orders.id))
      .where(inArray(orders.id, [...new Set(parcels.map(p => p.orderId))]))
  ]);
  return parcels.map(parcel => ({ parcel: internal ? parcel : { ...parcel, exception: parcel.exception ? "open" : null },
    placedAt: placements.find(p => p.id === parcel.orderId)?.validatedAt ?? placements.find(p => p.id === parcel.orderId)!.createdAt,
    refund: refunds.filter(r => r.parcelId === parcel.id).map(r => internal ? r : { ...r, reference: null })[0],
    reviewed: reviews.filter(r => r.parcelId === parcel.id).map(r => r.offerId),
    events: events.filter(e => e.parcelId === parcel.id && (internal || e.before !== e.after))
      .map(e => ({ id: e.id, kind: e.kind, after: e.after, createdAt: e.createdAt, reasonCode: internal ? e.reasonCode : null, reason: internal || e.before !== e.after ? e.reason : null })) }));
}
export type ParcelDetail = Awaited<ReturnType<typeof parcelDetails>>[number];

export async function buyerParcels(owner: CartOwner, orderId: string) {
  const db = getDatabase();
  const [order] = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.id, orderId), buyerOrderCondition(owner)));
  if (!order) throw new VendorError("missing");
  return parcelDetails(await db.select().from(subOrders).where(eq(subOrders.orderId, orderId)).orderBy(subOrders.shopId));
}

export async function vendorParcels(session: Applicant, shopId: string) {
  const shop = await requireShop(session, shopId);
  const rows = await getDatabase().select().from(subOrders).where(and(eq(subOrders.shopId, shopId), eq(subOrders.status, "placed")))
    .orderBy(desc(subOrders.changedAt), subOrders.id).limit(100);
  return { shop, parcels: (await parcelDetails(rows)).map(detail => ({ ...detail, parcel: { ...detail.parcel, address: {
    ...detail.parcel.address, email: "", phone: detail.parcel.deliveredAt || detail.parcel.fulfillmentState === "cancelled" ? "••••" + detail.parcel.address.phone.slice(-4) : detail.parcel.address.phone
  } } })) };
}

export async function staffOrders(token: string | undefined, query: string) {
  await requireStaff(token, "orders.read");
  const q = "%" + query.trim().slice(0, 160).replace(/[\\%_]/g, "\\$&") + "%";
  return getDatabase().select().from(orders).where(query ? or(
    sql`${orders.id}::text ilike ${q}`, sql`${orders.accountId}::text ilike ${q}`,
    sql`${orders.address}->>'email' ilike ${q}`, sql`${orders.address}->>'name' ilike ${q}`, sql`${orders.address}->>'phone' ilike ${q}`,
    sql`exists (select 1 from ${subOrders} where ${subOrders.orderId} = ${orders.id} and
      (${subOrders.id}::text ilike ${q} or ${subOrders.shopId}::text ilike ${q} or ${subOrders.shopName} ilike ${q}))`
  ) : undefined).orderBy(desc(orders.createdAt)).limit(100);
}

export async function staffOrder(token: string | undefined, id: string) {
  const actor = await requireStaff(token, "orders.read");
  const db = getDatabase();
  const [order] = await db.select().from(orders).where(eq(orders.id, id));
  if (!order) throw new StaffError("missing");
  const [parcels, cases, assignees] = await Promise.all([
    db.select().from(subOrders).where(eq(subOrders.orderId, id)),
    db.select({ record: supportCases, owner: staffAccounts.email }).from(supportCases)
      .leftJoin(staffAccounts, eq(staffAccounts.accountId, supportCases.ownerId)).where(eq(supportCases.orderId, id))
      .orderBy(desc(supportCases.updatedAt)),
    allows(actor, "orders.support") ? db.select({ id: staffAccounts.accountId, email: staffAccounts.email }).from(staffAccounts)
      .where(and(eq(staffAccounts.status, "active"), or(eq(staffAccounts.email, superadminEmail), sql`'orders.support' = any(${staffAccounts.permissions})`))).orderBy(staffAccounts.email) : []
  ]);
  const events = cases.length ? await db.select().from(supportEvents).where(inArray(supportEvents.caseId, cases.map(c => c.record.id))).orderBy(desc(supportEvents.createdAt)) : [];
  return { order, parcels: await parcelDetails(parcels, true), assignees, cases: cases.map(c => ({ ...c, events: events.filter(e => e.caseId === c.record.id) })) };
}

async function restoreStock(tx: IdentityTransaction, parcel: Parcel) {
  for (const line of parcel.lines) {
    const [reservation] = await tx.update(stockReservations).set({ status: "released", releasedAt: new Date() })
      .where(and(eq(stockReservations.orderId, parcel.orderId), eq(stockReservations.offerId, line.offerId), eq(stockReservations.status, "committed")))
      .returning({ quantity: stockReservations.quantity });
    if (!reservation || reservation.quantity !== line.quantity) throw new VendorError("conflict");
    await tx.update(inventory).set({ quantity: sql`${inventory.quantity} + ${reservation.quantity}` }).where(eq(inventory.offerId, line.offerId));
    await tx.update(offers).set({ revision: sql`${offers.revision} + 1` }).where(eq(offers.id, line.offerId));
  }
}

async function recordReview(tx: IdentityTransaction, parcel: Parcel, action: Extract<ParcelAction, { action: "review" }>) {
  const line = parcel.lines.find(l => l.offerId === action.offerId);
  if (!line || !canReview(parcel)) throw new VendorError("conflict");
  const [inserted] = await tx.insert(purchaseReviews).values({ parcelId: parcel.id, offerId: line.offerId, productId: line.productId, shopId: parcel.shopId, rating: action.rating, body: action.body })
    .onConflictDoNothing().returning({ rating: purchaseReviews.rating });
  if (!inserted) throw new VendorError("conflict");
  const [product] = await tx.select({ rating: sql<number>`round(avg(${purchaseReviews.rating}) * 100)::integer`, count: sql<number>`count(*)::integer` })
    .from(purchaseReviews).where(eq(purchaseReviews.productId, line.productId));
  const [shop] = await tx.select({ rating: sql<number>`round(avg(${purchaseReviews.rating}) * 100)::integer` }).from(purchaseReviews).where(eq(purchaseReviews.shopId, parcel.shopId));
  await tx.insert(productDiscovery).values({ productId: line.productId, ratingHundredths: product.rating, ratingCount: product.count })
    .onConflictDoUpdate({ target: productDiscovery.productId, set: { ratingHundredths: product.rating, ratingCount: product.count } });
  await tx.insert(shopPerformance).values({ shopId: parcel.shopId, ratingHundredths: shop.rating })
    .onConflictDoUpdate({ target: shopPerformance.shopId, set: { ratingHundredths: shop.rating } });
}

export async function actOnParcel(actor: Actor, parcelId: string, action: ParcelAction, courier: CourierAdapter = manualCourier) {
  return getDatabase().transaction(async tx => {
    // Match checkout/catalog lock ordering for stock changes and review aggregates.
    await tx.execute(sql`select pg_advisory_xact_lock(921704)`);
    const staff = actor.type === "staff" ? await requireStaff(actor.token, financeActions.includes(action.action) ? "finance.manage" : "orders.support", tx) : null;
    const allowed = actor.type === "staff" ? [...staffActions, ...financeActions] : actor.type === "vendor" ? vendorActions : buyerActions;
    if (!allowed.includes(action.action)) throw new VendorError("forbidden");
    if (actor.type === "vendor") await requireShop(actor.session, actor.shopId, tx);
    const [record] = await tx.select({ parcel: subOrders, order: orders }).from(subOrders).innerJoin(orders, eq(orders.id, subOrders.orderId))
      .where(and(eq(subOrders.id, parcelId), actor.type === "vendor" ? eq(subOrders.shopId, actor.shopId) :
        actor.type === "buyer" ? buyerOrderCondition(actor.owner) : undefined)).for("update");
    if (!record) throw new VendorError("missing");
    const { parcel, order } = record;
    if (order.status !== "placed" || parcel.status !== "placed") throw new VendorError("conflict");
    const now = new Date();
    const state = parcel.fulfillmentState;
    const transition = transitions[action.action];
    if (transition && !transition.from.includes(state)) throw new VendorError("conflict");
    if (action.action === "request_return" && !canReturn(parcel, now)) throw new VendorError("conflict");
    const next = transition?.to ?? state;
    const changes: Partial<typeof subOrders.$inferInsert> = { fulfillmentState: next, changedAt: now };
    const reason = "reason" in action ? action.reason : null;
    if (action.action === "ship") {
      changes.tracking = await courier.tracking(action.tracking);
      changes.shippedAt = now;
    }
    if (action.action === "deliver") changes.deliveredAt = now;
    if (action.action === "exception") {
      if (state === "cancelled" || state === "returned") throw new VendorError("conflict");
      if (action.reasonCode && (order.paymentMethod !== "cod" || state !== "shipped")) throw new VendorError("conflict");
      changes.exception = action.reason;
    }
    if (action.action === "clear_exception") {
      if (!parcel.exception) throw new VendorError("conflict");
      changes.exception = null;
    }
    if (action.action === "cancel") await restoreStock(tx, parcel);
    let amountPoisha: number | null = null;
    let refundBefore: string | null = null;
    let refundAfter: string | null = null;
    if (action.action === "cancel" || action.action === "receive_return") {
      // D-15 draft uses the original parcel allocation. A pre-shipment COD cancellation collects nothing.
      amountPoisha = action.action === "cancel" && order.paymentMethod === "cod" ? 0 : parcel.totalPoisha;
      if (amountPoisha > 0) {
        await tx.insert(parcelRefunds).values({ parcelId, amountPoisha, method: order.paymentMethod });
        refundAfter = "pending";
      }
      changes.exception = null;
    }
    if (action.action === "approve_refund" || action.action === "record_refund") {
      const [updated] = await tx.update(parcelRefunds).set({ status: action.action === "approve_refund" ? "approved" : "recorded",
        ...(action.action === "record_refund" ? { reference: action.reference } : {}), updatedAt: now })
        .where(and(eq(parcelRefunds.parcelId, parcelId), eq(parcelRefunds.status, action.action === "approve_refund" ? "pending" : "approved"))).returning();
      if (!updated) throw new VendorError("conflict");
      amountPoisha = updated.amountPoisha;
      refundBefore = action.action === "approve_refund" ? "pending" : "approved";
      refundAfter = updated.status;
    }
    if (action.action === "review") await recordReview(tx, parcel, action);
    await tx.update(subOrders).set(changes).where(eq(subOrders.id, parcelId));
    const actorId = staff?.accountId ?? (actor.type === "vendor" ? actor.session.accountId : actor.type === "buyer" ? ownerKey(actor.owner) : "");
    const [event] = await tx.insert(parcelEvents).values({ parcelId, orderId: order.id, shopId: parcel.shopId, kind: action.action,
      before: state, after: next, actorType: actor.type, actorId, reason, reasonCode: action.action === "exception" ? action.reasonCode : undefined, amountPoisha, createdAt: now }).returning();
    if (transition || financeActions.includes(action.action)) {
      const copy = fulfillmentCopy[order.locale];
      const status = transition ? copy.statuses[next] : copy.refundStates[action.action === "approve_refund" ? "approved" : "recorded"];
      await tx.insert(fulfillmentNotices).values({ eventId: event.id, phone: order.address.phone, locale: order.locale, message: transition ? copy.notification(parcel.shopName, status) : copy.refundNotification(parcel.shopName, status) });
    }
    if (staff) await recordStaffAudit(tx, staff, { action: "parcel." + action.action, targetType: "order.parcel", targetId: parcelId,
      before: { state, exception: parcel.exception, refundStatus: refundBefore }, after: { state: next, refundStatus: refundAfter, exception: changes.exception === undefined ? parcel.exception : changes.exception, amountPoisha, reasonCode: event.reasonCode, eventId: event.id } });
    return { state: next, eventId: event.id };
  });
}

export async function buyerUpdates(owner: CartOwner) {
  return getDatabase().select({ eventId: parcelEvents.id, orderId: orders.id, kind: parcelEvents.kind, state: parcelEvents.after,
    shopName: subOrders.shopName, createdAt: parcelEvents.createdAt }).from(fulfillmentNotices)
    .innerJoin(parcelEvents, eq(parcelEvents.id, fulfillmentNotices.eventId)).innerJoin(orders, eq(orders.id, parcelEvents.orderId))
    .innerJoin(subOrders, eq(subOrders.id, parcelEvents.parcelId)).where(buyerOrderCondition(owner))
    .orderBy(desc(parcelEvents.createdAt)).limit(100);
}

export async function actOnSupport(token: string | undefined, orderId: string, action: SupportAction) {
  return getDatabase().transaction(async tx => {
    const actor = await requireStaff(token, "orders.support", tx);
    const [order] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order) throw new StaffError("missing");
    const now = new Date();
    let before: typeof supportCases.$inferSelect | undefined;
    let after: typeof supportCases.$inferSelect;
    if (action.action === "open") {
      if (action.parcelId) {
        const [parcel] = await tx.select({ id: subOrders.id }).from(subOrders).where(and(eq(subOrders.id, action.parcelId), eq(subOrders.orderId, orderId)));
        if (!parcel) throw new StaffError("invalid");
      }
      [after] = await tx.insert(supportCases).values({ orderId, parcelId: action.parcelId, subject: action.subject, ownerId: actor.accountId }).returning();
    } else {
      [before] = await tx.select().from(supportCases).where(and(eq(supportCases.id, action.caseId), eq(supportCases.orderId, orderId))).for("update");
      if (!before) throw new StaffError("missing");
      if (action.action === "resolve" && before.status !== "open" || action.action === "reopen" && before.status !== "resolved") throw new StaffError("conflict");
      let ownerId = actor.accountId;
      if (action.action === "assign" && action.ownerId) {
        const [assignee] = await tx.select().from(staffAccounts).where(and(eq(staffAccounts.accountId, action.ownerId), eq(staffAccounts.status, "active")));
        if (!assignee || assignee.email !== superadminEmail && !assignee.permissions.includes("orders.support")) throw new StaffError("invalid");
        ownerId = assignee.accountId;
      }
      [after] = await tx.update(supportCases).set({ updatedAt: now,
        ...(action.action === "assign" ? { ownerId } : {}),
        ...(action.action === "resolve" ? { status: "resolved" as const } : action.action === "reopen" ? { status: "open" as const } : {})
      }).where(eq(supportCases.id, before.id)).returning();
    }
    await tx.insert(supportEvents).values({ caseId: after.id, actorId: actor.accountId, actorLabel: actor.email, kind: action.action, note: action.note });
    await recordStaffAudit(tx, actor, { action: "support." + action.action, targetType: "order.support", targetId: after.id,
      before: before ? { status: before.status, ownerId: before.ownerId } : undefined,
      after: { status: after.status, ownerId: after.ownerId, orderId, parcelId: after.parcelId } });
    return { id: after.id };
  });
}

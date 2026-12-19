import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { orders, subOrders, parcelRefunds, parcelEvents, paymentAttempts, paymentExceptions } from "@rish/db/order-schema";
import { codCollections, adjustments, exceptionReviews, payoutRuns, payoutEntries, type EarningsAmounts, type PayoutSnapshot } from "@rish/db/finance-schema";
import { products } from "@rish/db/catalog-schema";
import { shops } from "@rish/db/vendor-schema";
import type { IdentityTransaction } from "../auth/identity-store";
import { requireStaff } from "../backoffice/session";
import { StaffError } from "../backoffice/contracts";
import { recordStaffAudit } from "../backoffice/audit";
import { requireShop, type Applicant } from "../vendor/service";
import { gatewayReference } from "../payments/sslcommerz";
import { currentMarketplacePolicy } from "../marketplace/current";
import { balanceEligibility, dhakaCutoff, earningsAmounts, periodStart, settlementSnapshot, weeklySchedule, type Issue } from "./calculate";
import type { FinanceAction } from "./contracts";

type Reader = IdentityTransaction | ReturnType<typeof getDatabase>;
const sum = <T>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
const latest = (dates: (Date | null | undefined)[]) => {
  const times = dates.flatMap(date => date ? [date.getTime()] : []);
  return times.length ? new Date(Math.max(...times)) : null;
};

async function categoriesFor(db: Reader, ids: string[]) {
  return new Map((ids.length ? await db.select({ id: products.id, categoryId: products.categoryId }).from(products)
    .where(inArray(products.id, [...new Set(ids)])) : []).map(row => [row.id, row.categoryId]));
}

async function loadLedger(db: Reader, now: Date, shopId?: string) {
  const settings = (await currentMarketplacePolicy(db)).value.finance;
  const rows = await db.select({ parcel: subOrders, orderId: orders.id, orderStatus: orders.status, method: orders.paymentMethod,
    orderTotal: orders.totalPoisha, currency: orders.currency, placedAt: orders.createdAt, suspendedAt: shops.suspendedAt,
    refund: parcelRefunds, entry: payoutEntries, run: payoutRuns })
    .from(subOrders).innerJoin(orders, eq(subOrders.orderId, orders.id)).innerJoin(shops, eq(subOrders.shopId, shops.id))
    .leftJoin(parcelRefunds, eq(parcelRefunds.parcelId, subOrders.id)).leftJoin(payoutEntries, eq(payoutEntries.parcelId, subOrders.id))
    .leftJoin(payoutRuns, eq(payoutRuns.id, payoutEntries.runId))
    .where(shopId ? and(eq(subOrders.shopId, shopId), eq(orders.status, "placed")) : undefined)
    .orderBy(desc(orders.createdAt), subOrders.id);
  const orderIds = [...new Set(rows.map(row => row.orderId))];
  const parcelIds = rows.map(row => row.parcel.id);
  const [attempts, totals, collections, changes, events, categories] = await Promise.all([
    orderIds.length ? db.select().from(paymentAttempts).where(inArray(paymentAttempts.orderId, orderIds)) : [],
    orderIds.length ? db.select({ orderId: subOrders.orderId, total: sql<number>`sum(${subOrders.totalPoisha})::bigint`.mapWith(Number) })
      .from(subOrders).where(inArray(subOrders.orderId, orderIds)).groupBy(subOrders.orderId) : [],
    parcelIds.length ? db.select().from(codCollections).where(inArray(codCollections.parcelId, parcelIds)) : [],
    parcelIds.length ? db.select().from(adjustments).where(inArray(adjustments.parcelId, parcelIds)).orderBy(desc(adjustments.createdAt)) : [],
    parcelIds.length ? db.select({ id: parcelEvents.id, parcelId: parcelEvents.parcelId, kind: parcelEvents.kind, createdAt: parcelEvents.createdAt })
      .from(parcelEvents).where(and(inArray(parcelEvents.parcelId, parcelIds),
        inArray(parcelEvents.kind, ["deliver", "cancel", "receive_return", "decline_return", "clear_exception", "approve_refund", "record_refund"]))).orderBy(desc(parcelEvents.createdAt)) : [],
    categoriesFor(db, rows.filter(row => !row.parcel.settlementSnapshot).flatMap(row => row.parcel.lines.map(line => line.productId)))
  ]);
  const exceptions = attempts.length ? await db.select({ attemptId: paymentExceptions.attemptId, reviewed: exceptionReviews.exceptionId, reviewedAt: exceptionReviews.reviewedAt })
    .from(paymentExceptions).leftJoin(exceptionReviews, eq(exceptionReviews.exceptionId, paymentExceptions.id))
    .where(inArray(paymentExceptions.attemptId, attempts.map(a => a.id))) : [];
  const totalsByOrder = new Map(totals.map(row => [row.orderId, row.total]));
  return rows.map(row => {
    const { parcel, refund, method, orderStatus, orderTotal, currency, entry, run } = row;
    const placed = orderStatus === "placed" && parcel.status === "placed";
    const cod = method === "cod";
    const related = attempts.filter(a => a.orderId === row.orderId);
    const confirmed = related.filter(a => a.status === "paid");
    const payment = confirmed.length === 1 ? confirmed[0] : null;
    const relatedExceptions = exceptions.filter(e => related.some(a => a.id === e.attemptId));
    const onlineMatched = Boolean(payment && payment.amountPoisha === orderTotal && payment.currency === currency && payment.method === method &&
      currency === "BDT" && payment.validationId && payment.bankTransactionId && payment.validatedAt && placed);
    const remittances = collections.filter(c => c.parcelId === parcel.id).sort((a, b) => a.provider.localeCompare(b.provider) || a.reference.localeCompare(b.reference));
    const collected = cod ? sum(remittances, c => c.amountPoisha) : onlineMatched ? parcel.totalPoisha : 0;
    const parcelChanges = changes.filter(c => c.parcelId === parcel.id);
    const parcelEvents = events.filter(e => e.parcelId === parcel.id);
    const snapshot = parcel.settlementSnapshot ?? settlementSnapshot(parcel.lines, parcel.amounts, method, categories, settings, "legacy_confirmed", row.placedAt);
    const amounts = earningsAmounts({ amounts: parcel.amounts, snapshot, fulfillmentState: parcel.fulfillmentState,
      collectedPoisha: collected, refundPoisha: refund?.amountPoisha ?? 0,
      refundRecordedPoisha: refund?.status === "recorded" ? refund.amountPoisha : 0,
      adjustmentPoisha: sum(parcelChanges, c => c.amountPoisha) });
    const issues: Issue[] = [];
    if (placed) {
      if (!parcel.settlementSnapshot) issues.push("policy_review");
      if (!cod && !onlineMatched) issues.push("payment_mismatch");
      if (!cod && relatedExceptions.some(e => !e.reviewed)) issues.push("payment_exception");
      if (cod && parcel.deliveredAt && collected !== parcel.totalPoisha)
        issues.push(collected === 0 ? "cod_missing" : collected < parcel.totalPoisha ? "cod_under" : "cod_over");
      if (cod && !parcel.deliveredAt && collected > 0) issues.push("cod_over");
      const expectedRefund = parcel.fulfillmentState === "returned" || parcel.fulfillmentState === "cancelled" && !cod ? parcel.totalPoisha : 0;
      if (expectedRefund > 0 && !refund) issues.push("refund_missing");
      if (refund && expectedRefund === 0) issues.push("unexpected_refund");
      else if (refund && (refund.amountPoisha !== expectedRefund || refund.method !== method || refund.status === "recorded" && !refund.reference)) issues.push("refund_mismatch");
      if (refund && refund.status !== "recorded") issues.push("refund_pending");
      if (parcel.exception) issues.push("parcel_exception");
      if (amounts.netPoisha < 0) issues.push("negative_balance");
      if (row.suspendedAt) issues.push("suspended_shop");
      if (amounts.adjustmentPoisha !== 0 && ["cancelled", "returned"].includes(parcel.fulfillmentState)) issues.push("reversed_adjustment");
      if (totalsByOrder.get(row.orderId) !== orderTotal || amounts.customerTotalPoisha !== parcel.totalPoisha ||
          amounts.grossPoisha !== sum(parcel.lines, line => line.pricePoisha * line.quantity) ||
          amounts.grossPoisha + amounts.deliveryFeesPoisha - amounts.shopDiscountPoisha - amounts.platformFundingPoisha !== parcel.totalPoisha ||
          sum(snapshot.commissionLines, line => line.grossPoisha) !== amounts.grossPoisha) issues.push("allocation_mismatch");
    }
    const fundsAt = cod ? collected === parcel.totalPoisha && parcel.deliveredAt ? latest(remittances.map(c => c.matchedAt ?? c.recordedAt)) ?? parcel.deliveredAt : null
      : onlineMatched ? payment!.validatedAt : null;
    const eligibility = balanceEligibility({ placed, state: parcel.fulfillmentState, deliveredAt: parcel.deliveredAt, returnWindowDays: parcel.returnWindowDays,
      fundsAt, policyAt: parcel.settlementSnapshot ? new Date(snapshot.capturedAt) : null,
      adjustmentAt: latest(parcelChanges.map(c => c.createdAt)),
      resolutionAt: latest([...parcelEvents.filter(e => e.kind === "decline_return" || e.kind === "clear_exception").map(e => e.createdAt),
        ...relatedExceptions.map(e => e.reviewedAt)]),
      issues, netPoisha: amounts.netPoisha, prepared: Boolean(entry) }, now);
    return { parcelId: parcel.id, orderId: row.orderId, shopId: parcel.shopId, shopName: parcel.shopName,
      placedAt: row.placedAt, placed, fulfillmentState: parcel.fulfillmentState, paymentMethod: method,
      paymentReference: cod ? remittances.map(c => c.provider + " / " + c.reference).join("; ") || null : payment?.bankTransactionId ?? null,
      paymentConfirmed: cod ? Boolean(fundsAt) : onlineMatched, refund: refund ? { status: refund.status, amountPoisha: refund.amountPoisha, reference: refund.reference } : null,
      deliveredAt: parcel.deliveredAt, returnWindowDays: parcel.returnWindowDays, policySource: parcel.settlementSnapshot?.source ?? "legacy_estimate",
      commissionLines: snapshot.commissionLines, amounts, issues, ...eligibility,
      runId: run?.id ?? null, cutoff: run?.cutoff ?? null, events: parcelEvents, adjustments: parcelChanges, remittances };
  });
}

export type LedgerRow = Awaited<ReturnType<typeof loadLedger>>[number];

function summarize(rows: LedgerRow[]) {
  const placed = rows.filter(row => row.placed);
  const total = (key: keyof EarningsAmounts) => sum(placed, row => row.amounts[key]);
  return { grossPoisha: total("grossPoisha"), commissionPoisha: total("commissionPoisha"),
    feesPoisha: total("deliveryFeesPoisha") + total("processingFeePoisha"), collectedPoisha: total("collectedPoisha"),
    refundPoisha: total("refundPoisha"), refundRecordedPoisha: total("refundRecordedPoisha"), netPoisha: total("netPoisha"),
    shopDiscountPoisha: total("shopDiscountPoisha"), platformFundingPoisha: total("platformFundingPoisha"),
    reversalPoisha: total("reversalPoisha"), adjustmentPoisha: total("adjustmentPoisha"), eligiblePoisha: sum(placed.filter(r => r.balanceState === "eligible"), r => r.amounts.netPoisha),
    preparedPoisha: sum(placed.filter(r => r.balanceState === "prepared"), r => r.amounts.netPoisha),
    heldPoisha: sum(placed.filter(r => r.balanceState === "held" || r.balanceState === "review"), r => Math.max(0, r.amounts.netPoisha)) };
}

function snapshotFor(row: LedgerRow): PayoutSnapshot {
  return { orderId: row.orderId, parcelId: row.parcelId, shopName: row.shopName, paymentMethod: row.paymentMethod,
    paymentReference: row.paymentReference, eligibleAt: row.eligibleAt!.toISOString(), amounts: row.amounts };
}

function eligibleFor(row: LedgerRow, cutoff: Date, runId?: string) {
  return (row.balanceState === "eligible" || row.balanceState === "prepared" && row.runId === runId) &&
    row.eligibleAt !== null && row.eligibleAt <= cutoff && row.amounts.netPoisha > 0;
}

function sameSnapshot(a: PayoutSnapshot, b: PayoutSnapshot) {
  // Compare properties explicitly since PostgreSQL jsonb canonicalizes object key order.
  return a.orderId === b.orderId && a.parcelId === b.parcelId && a.shopName === b.shopName &&
    a.paymentMethod === b.paymentMethod && a.paymentReference === b.paymentReference && a.eligibleAt === b.eligibleAt &&
    (Object.keys(a.amounts) as (keyof EarningsAmounts)[]).every(key => a.amounts[key] === b.amounts[key]);
}

async function listRuns(db: Reader, rows: LedgerRow[], shopId?: string) {
  const [runs, entries] = await Promise.all([
    db.select().from(payoutRuns).orderBy(desc(payoutRuns.cutoff)),
    db.select().from(payoutEntries).where(shopId ? eq(payoutEntries.shopId, shopId) : undefined)
  ]);
  return runs.flatMap(run => {
    const items = entries.filter(entry => entry.runId === run.id);
    if (shopId && !items.length) return [];
    const cutoff = dhakaCutoff(run.cutoff)!;
    const stale = items.some(item => {
      const row = rows.find(r => r.parcelId === item.parcelId);
      return !row || !eligibleFor(row, cutoff, run.id) || !sameSnapshot(item.snapshot, snapshotFor(row));
    });
    return [{ id: run.id, cutoff: run.cutoff, periodStart: run.periodStart, preparedAt: run.preparedAt, stale,
      parcels: items.length, shops: new Set(items.map(item => item.shopId)).size,
      netPoisha: sum(items, item => item.snapshot.amounts.netPoisha) }];
  });
}

export async function vendorEarnings(session: Applicant, shopId: string) {
  const shop = await requireShop(session, shopId);
  return getDatabase().transaction(async tx => {
    const now = new Date(), rows = await loadLedger(tx, now, shopId);
    const runs = await listRuns(tx, rows, shopId);
    // A parent gateway reference can span several shops. Vendor records expose only the shop allocation.
    return { shop: { id: shop.id, name: shop.name }, summary: summarize(rows), schedule: weeklySchedule(now, (await currentMarketplacePolicy(tx)).value.finance.payoutWeekday),
      rows: rows.map(row => ({
        parcelId: row.parcelId, orderId: row.orderId, shopId: row.shopId, shopName: row.shopName, placedAt: row.placedAt,
        placed: row.placed, fulfillmentState: row.fulfillmentState, paymentMethod: row.paymentMethod, paymentConfirmed: row.paymentConfirmed,
        deliveredAt: row.deliveredAt, returnWindowDays: row.returnWindowDays, policySource: row.policySource, commissionLines: row.commissionLines,
        amounts: row.amounts, issues: row.issues, balanceState: row.balanceState, eligibleAt: row.eligibleAt, runId: row.runId, cutoff: row.cutoff,
        refund: row.refund ? { status: row.refund.status, amountPoisha: row.refund.amountPoisha } : null,
        adjustments: row.adjustments.map(change => ({ amountPoisha: change.amountPoisha, reason: change.reason, createdAt: change.createdAt }))
      })),
      runs };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function staffFinance(token: string | undefined, query = "") {
  await requireStaff(token, "finance.read");
  return getDatabase().transaction(async tx => {
    const now = new Date(), rows = await loadLedger(tx, now);
    const [payments, exceptions, collectionRows, runs] = await Promise.all([
      tx.select({ id: paymentAttempts.id, orderId: paymentAttempts.orderId, reference: paymentAttempts.reference,
        status: paymentAttempts.status, amountPoisha: paymentAttempts.amountPoisha, currency: paymentAttempts.currency,
        validationId: paymentAttempts.validationId, bankTransactionId: paymentAttempts.bankTransactionId, validatedAt: paymentAttempts.validatedAt,
        expectedPoisha: orders.totalPoisha, expectedCurrency: orders.currency })
        .from(paymentAttempts).innerJoin(orders, eq(orders.id, paymentAttempts.orderId)).orderBy(desc(paymentAttempts.createdAt)),
      tx.select({ exception: paymentExceptions, review: exceptionReviews, orderId: paymentAttempts.orderId })
        .from(paymentExceptions).leftJoin(exceptionReviews, eq(exceptionReviews.exceptionId, paymentExceptions.id))
        .leftJoin(paymentAttempts, eq(paymentAttempts.id, paymentExceptions.attemptId)).orderBy(desc(paymentExceptions.createdAt)),
      tx.select({ collection: codCollections, shopName: subOrders.shopName, orderId: subOrders.orderId }).from(codCollections)
        .leftJoin(subOrders, eq(subOrders.id, codCollections.parcelId)).orderBy(desc(codCollections.recordedAt)),
      listRuns(tx, rows)
    ]);
    const q = query.trim().toLowerCase().slice(0, 160);
    const filtered = rows.filter(r => !q || [r.orderId, r.parcelId, r.shopId, r.shopName, r.paymentReference].some(value => value?.toLowerCase().includes(q)));
    const matches = (...values: (string | null | undefined)[]) => !q || values.some(value => value?.toLowerCase().includes(q));
    const paymentRows = payments.map(p => ({ ...p, providerReference: gatewayReference(p.reference) })).filter(p => matches(p.orderId, p.reference, p.providerReference, p.validationId, p.bankTransactionId));
    const exceptionRows = exceptions.filter(e => matches(e.orderId, e.exception.reference, e.exception.validationId, e.exception.observation.bankTransactionId));
    const remittances = collectionRows.map(row => ({ ...row.collection, shopName: row.shopName, orderId: row.orderId }))
      .filter(c => matches(c.parcelId, c.orderId, c.shopName, c.provider, c.reference));
    return { summary: summarize(filtered), schedule: weeklySchedule(now, (await currentMarketplacePolicy(tx)).value.finance.payoutWeekday),
      rows: filtered.slice(0, 100), totalRows: filtered.length, payments: paymentRows.slice(0, 100), exceptions: exceptionRows.slice(0, 100), collections: remittances.slice(0, 100), runs };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

async function placedParcel(tx: IdentityTransaction, parcelId: string) {
  const [row] = await tx.select({ parcel: subOrders, method: orders.paymentMethod, status: orders.status }).from(subOrders)
    .innerJoin(orders, eq(orders.id, subOrders.orderId)).where(eq(subOrders.id, parcelId)).for("update");
  if (!row) throw new StaffError("missing");
  if (row.status !== "placed" || row.parcel.status !== "placed") throw new StaffError("conflict");
  return row;
}

async function validateCodParcel(tx: IdentityTransaction, parcelId: string) {
  const row = await placedParcel(tx, parcelId);
  if (row.method !== "cod" || !row.parcel.deliveredAt || row.parcel.fulfillmentState === "cancelled") throw new StaffError("conflict");
}

export async function actOnFinance(token: string | undefined, action: FinanceAction) {
  return getDatabase().transaction(async tx => {
    // Match payment/fulfillment/placement's lock so an export is prepared from a coherent ledger.
    await tx.execute(sql`select pg_advisory_xact_lock(921704)`);
    const actor = await requireStaff(token, "finance.manage", tx);
    const now = new Date();
    if (action.action === "record_cod") {
      const [existing] = await tx.select().from(codCollections).where(and(eq(codCollections.provider, action.provider), eq(codCollections.reference, action.reference)));
      if (existing) {
        if (existing.amountPoisha !== action.amountPoisha || action.parcelId && action.parcelId !== existing.parcelId) throw new StaffError("conflict");
        return { id: existing.id };
      }
      if (action.parcelId) await validateCodParcel(tx, action.parcelId);
      const [row] = await tx.insert(codCollections).values({ provider: action.provider, reference: action.reference, amountPoisha: action.amountPoisha,
        parcelId: action.parcelId, matchedAt: action.parcelId ? now : null, actorId: actor.accountId }).returning();
      await recordStaffAudit(tx, actor, { action: "finance.record_cod", targetType: "finance.cod", targetId: row.id,
        after: { parcelId: row.parcelId, provider: row.provider, reference: row.reference, amountPoisha: row.amountPoisha } });
      return { id: row.id };
    }
    if (action.action === "match_cod") {
      const [row] = await tx.select().from(codCollections).where(eq(codCollections.id, action.collectionId)).for("update");
      if (!row) throw new StaffError("missing");
      if (row.parcelId === action.parcelId) return { id: row.id };
      if (action.parcelId) await validateCodParcel(tx, action.parcelId);
      await tx.update(codCollections).set({ parcelId: action.parcelId, matchedAt: action.parcelId ? now : null }).where(eq(codCollections.id, row.id));
      await recordStaffAudit(tx, actor, { action: "finance.match_cod", targetType: "finance.cod", targetId: row.id,
        before: { parcelId: row.parcelId }, after: { parcelId: action.parcelId, reason: action.reason } });
      return { id: row.id };
    }
    if (action.action === "adjust") {
      const [existing] = await tx.select().from(adjustments).where(eq(adjustments.reference, action.reference));
      if (existing) {
        if (existing.parcelId !== action.parcelId || existing.amountPoisha !== action.amountPoisha || existing.reason !== action.reason) throw new StaffError("conflict");
        return { id: existing.id };
      }
      await placedParcel(tx, action.parcelId);
      const [row] = await tx.insert(adjustments).values({ parcelId: action.parcelId, amountPoisha: action.amountPoisha,
        reference: action.reference, reason: action.reason, actorId: actor.accountId }).returning();
      await recordStaffAudit(tx, actor, { action: "finance.adjust", targetType: "finance.adjustment", targetId: row.id,
        after: { parcelId: row.parcelId, reference: row.reference, amountPoisha: row.amountPoisha, reason: row.reason } });
      return { id: row.id };
    }
    if (action.action === "review_exception") {
      const [exception] = await tx.select({ id: paymentExceptions.id }).from(paymentExceptions).where(eq(paymentExceptions.id, action.exceptionId));
      if (!exception) throw new StaffError("missing");
      const [existing] = await tx.select().from(exceptionReviews).where(eq(exceptionReviews.exceptionId, exception.id));
      if (existing) {
        if (existing.note !== action.note) throw new StaffError("conflict");
        return { id: exception.id };
      }
      await tx.insert(exceptionReviews).values({ exceptionId: exception.id, note: action.note, actorId: actor.accountId });
      await recordStaffAudit(tx, actor, { action: "finance.review_exception", targetType: "payment.exception", targetId: exception.id,
        after: { reviewed: true, note: action.note } });
      return { id: exception.id };
    }
    if (action.action === "confirm_policy") {
      const { parcel, method } = await placedParcel(tx, action.parcelId);
      if (parcel.settlementSnapshot?.source === "checkout") throw new StaffError("conflict");
      if (parcel.settlementSnapshot) return { id: parcel.id };
      const categories = await categoriesFor(tx, parcel.lines.map(line => line.productId));
      const snapshot = settlementSnapshot(parcel.lines, parcel.amounts, method, categories, (await currentMarketplacePolicy(tx)).value.finance, "legacy_confirmed", now);
      await tx.update(subOrders).set({ settlementSnapshot: snapshot }).where(eq(subOrders.id, parcel.id));
      await recordStaffAudit(tx, actor, { action: "finance.confirm_policy", targetType: "order.parcel", targetId: parcel.id,
        after: { source: snapshot.source, commissionPoisha: sum(snapshot.commissionLines, line => line.commissionPoisha),
          processingFeePoisha: snapshot.processingFeePoisha, reason: action.reason } });
      return { id: parcel.id };
    }

    const cutoff = dhakaCutoff(action.cutoff);
    if (!cutoff || cutoff > now || new Date(action.cutoff + "T00:00:00Z").getUTCDay() !== (await currentMarketplacePolicy(tx)).value.finance.payoutWeekday) throw new StaffError("invalid");
    const [prior] = await tx.select().from(payoutRuns).where(eq(payoutRuns.cutoff, action.cutoff));
    const ledger = await loadLedger(tx, now);
    const eligible = ledger.filter(row => eligibleFor(row, cutoff, prior?.id));
    const existing = prior ? await tx.select().from(payoutEntries).where(eq(payoutEntries.runId, prior.id)) : [];
    if (prior && eligible.length === existing.length && eligible.every(row => {
      const item = existing.find(e => e.parcelId === row.parcelId);
      return item && sameSnapshot(item.snapshot, snapshotFor(row));
    })) return { id: prior.id };
    if (!prior && !eligible.length) throw new StaffError("conflict");
    const run = prior ?? (await tx.insert(payoutRuns).values({ cutoff: action.cutoff, periodStart: periodStart(action.cutoff), actorId: actor.accountId }).returning())[0];
    if (prior) {
      await tx.delete(payoutEntries).where(eq(payoutEntries.runId, run.id));
      await tx.update(payoutRuns).set({ actorId: actor.accountId, preparedAt: now }).where(eq(payoutRuns.id, run.id));
    }
    if (eligible.length) await tx.insert(payoutEntries).values(eligible.map(row => ({ parcelId: row.parcelId, runId: run.id, shopId: row.shopId, snapshot: snapshotFor(row) })));
    await recordStaffAudit(tx, actor, { action: "finance.prepare_payout", targetType: "finance.payout_run", targetId: run.id,
      before: prior ? { parcels: existing.length, netPoisha: sum(existing, item => item.snapshot.amounts.netPoisha) } : undefined,
      after: { cutoff: run.cutoff, parcels: eligible.length, netPoisha: sum(eligible, row => row.amounts.netPoisha), status: "prepared" } });
    return { id: run.id };
  });
}

const csvCell = (value: string | number) => {
  if (typeof value === "number") return String(value);
  // Escape spreadsheet-formula prefixes in arbitrary vendor names/provider references.
  const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};

export async function payoutExport(token: string | undefined, id: string) {
  await requireStaff(token, "finance.read");
  return getDatabase().transaction(async tx => {
    const [run] = await tx.select().from(payoutRuns).where(eq(payoutRuns.id, id));
    if (!run) throw new StaffError("missing");
    const rows = await loadLedger(tx, new Date());
    const entries = await tx.select().from(payoutEntries).where(eq(payoutEntries.runId, id)).orderBy(payoutEntries.shopId, payoutEntries.parcelId);
    const cutoff = dhakaCutoff(run.cutoff)!;
    if (entries.some(item => {
      const row = rows.find(r => r.parcelId === item.parcelId);
      return !row || !eligibleFor(row, cutoff, id) || !sameSnapshot(item.snapshot, snapshotFor(row));
    })) throw new StaffError("conflict");
    const fields: (keyof EarningsAmounts)[] = ["grossPoisha", "shopDiscountPoisha", "platformFundingPoisha", "deliveryFeesPoisha", "processingFeePoisha",
      "commissionPoisha", "customerTotalPoisha", "collectedPoisha", "refundPoisha", "refundRecordedPoisha", "reversalPoisha", "adjustmentPoisha", "netPoisha"];
    const header = ["run_id", "cutoff", "status", "shop_id", "shop_name", "order_id", "parcel_id", "payment_method", "payment_reference", "eligible_at", ...fields];
    const records = entries.map(({ shopId, snapshot: s }) => [run.id, run.cutoff, "DRAFT_PREPARED", shopId, s.shopName,
      s.orderId, s.parcelId, s.paymentMethod, s.paymentReference ?? "", s.eligibleAt, ...fields.map(key => s.amounts[key])]);
    return { filename: "rish-draft-payout-" + run.cutoff + ".csv", content: "\uFEFF" + [header, ...records].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n" };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

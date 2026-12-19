import type { EarningsAmounts, SettlementSnapshot } from "@rish/db/finance-schema";
import type { OrderLine, ParcelAmounts, ParcelState } from "@rish/db/order-schema";
import { draftFinanceSettings, type FinanceSettings } from "./settings";

// All allocations use snapshotted integer poisha. Percentage commission rounds down to the poisha.
export function percentage(poisha: number, basisPoints: number) {
  return Number(BigInt(poisha) * BigInt(basisPoints) / 10_000n);
}

export function settlementSnapshot(lines: OrderLine[], amounts: ParcelAmounts, paymentMethod: string,
  categories: ReadonlyMap<string, string>, settings: FinanceSettings, source: SettlementSnapshot["source"], now: Date): SettlementSnapshot {
  const commissionLines = lines.map(line => {
    const categoryId = categories.get(line.productId) ?? null;
    const rateBps = settings.shopCommissionBps[line.shopId] ?? (categoryId ? settings.categoryCommissionBps[categoryId] : undefined)
      ?? settings.defaultCommissionBps;
    const grossPoisha = line.pricePoisha * line.quantity;
    return { offerId: line.offerId, categoryId, grossPoisha, rateBps, commissionPoisha: percentage(grossPoisha, rateBps) };
  });
  const processingFeeBps = paymentMethod === "cod" ? 0 : settings.onlineProcessingFeeBps;
  return { source, capturedAt: now.toISOString(), commissionLines, processingFeeBps,
    processingFeePoisha: percentage(amounts.totalPoisha ?? 0, processingFeeBps) };
}

export function earningsAmounts(input: {
  amounts: ParcelAmounts; snapshot: SettlementSnapshot; fulfillmentState: ParcelState; collectedPoisha: number;
  refundPoisha: number; refundRecordedPoisha: number; adjustmentPoisha: number;
}): EarningsAmounts {
  const { amounts, snapshot, collectedPoisha, refundPoisha, refundRecordedPoisha, adjustmentPoisha } = input;
  const grossPoisha = amounts.subtotalPoisha;
  const platformFundingPoisha = amounts.platformDiscountPoisha + amounts.promotionPoisha;
  const deliveryFeesPoisha = (amounts.standardFeePoisha ?? 0) + amounts.expressPoisha + amounts.codPoisha;
  const commissionPoisha = snapshot.commissionLines.reduce((sum, line) => sum + line.commissionPoisha, 0);
  const customerTotalPoisha = amounts.totalPoisha ?? 0;
  const processingFeePoisha = snapshot.processingFeePoisha;
  // Draft D-15: reimburse platform promotions, assign buyer-paid delivery/COD to
  // pass-through fees, and charge only the shop voucher to merchandise proceeds.
  const originalNet = customerTotalPoisha + platformFundingPoisha - deliveryFeesPoisha - commissionPoisha - processingFeePoisha;
  const reversed = input.fulfillmentState === "cancelled" || input.fulfillmentState === "returned";
  const reversalPoisha = reversed ? originalNet : 0;
  return { grossPoisha, shopDiscountPoisha: amounts.shopDiscountPoisha, platformFundingPoisha, deliveryFeesPoisha,
    processingFeePoisha, commissionPoisha, customerTotalPoisha, collectedPoisha, refundPoisha, refundRecordedPoisha,
    reversalPoisha, adjustmentPoisha, netPoisha: originalNet - reversalPoisha + adjustmentPoisha };
}

export type BalanceState = "pending_payment" | "held" | "eligible" | "prepared" | "reversed" | "review";
export type Issue = "policy_review" | "payment_mismatch" | "payment_exception" | "cod_missing" | "cod_under" | "cod_over" |
  "refund_missing" | "refund_mismatch" | "refund_pending" | "unexpected_refund" | "parcel_exception" | "negative_balance" | "suspended_shop" | "allocation_mismatch" | "reversed_adjustment";

export function balanceEligibility(input: {
  placed: boolean; state: ParcelState; deliveredAt: Date | null; returnWindowDays: number;
  fundsAt: Date | null; policyAt: Date | null; adjustmentAt: Date | null; returnDecisionAt: Date | null;
  issues: Issue[]; netPoisha: number; prepared: boolean;
}, now: Date) {
  const { placed, state, deliveredAt, returnWindowDays, fundsAt, policyAt, adjustmentAt, returnDecisionAt, issues, netPoisha, prepared } = input;
  if (!placed) return { balanceState: "pending_payment" as BalanceState, eligibleAt: null };
  if (issues.length) return { balanceState: "review" as BalanceState, eligibleAt: null };
  if (state === "cancelled" || state === "returned") return { balanceState: "reversed" as BalanceState, eligibleAt: null };
  if (!deliveredAt || !fundsAt || !policyAt || !["delivered", "return_declined"].includes(state))
    return { balanceState: "held" as BalanceState, eligibleAt: null };
  // The buyer can still request a return at the precise end of the window.
  const eligibleAt = new Date(Math.max(deliveredAt.getTime() + returnWindowDays * 86_400_000 + 1,
    fundsAt.getTime(), policyAt.getTime(), adjustmentAt?.getTime() ?? 0, returnDecisionAt?.getTime() ?? 0));
  return { balanceState: (eligibleAt > now ? "held" : netPoisha <= 0 ? "reversed" : prepared ? "prepared" : "eligible") as BalanceState, eligibleAt };
}

export function dhakaCutoff(date: string) {
  const result = new Date(date + "T00:00:00+06:00");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(result.getTime()) ||
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", dateStyle: "short" }).format(result) !== date) return null;
  return result;
}

export function weeklySchedule(now: Date, weekday = draftFinanceSettings.payoutWeekday) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", dateStyle: "short" }).format(now);
  const date = new Date(today + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() - weekday + 7) % 7);
  const latestCutoff = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 7);
  return { latestCutoff, nextCutoff: date.toISOString().slice(0, 10) };
}

export function periodStart(cutoff: string) {
  const date = new Date(cutoff + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - 7);
  return date.toISOString().slice(0, 10);
}

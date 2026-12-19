import { sql } from "drizzle-orm";
import { bigint, check, index, jsonb, pgSchema, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { subOrders, paymentExceptions } from "./order-schema.ts";
import { shops } from "./vendor-schema.ts";

export const finance = pgSchema("rish_finance");
const time = (name: string) => timestamp(name, { withTimezone: true });
const money = (name: string) => bigint(name, { mode: "number" });

export type SettlementSnapshot = {
  source: "checkout" | "legacy_confirmed";
  capturedAt: string;
  commissionLines: { offerId: string; categoryId: string | null; grossPoisha: number; rateBps: number; commissionPoisha: number }[];
  processingFeeBps: number;
  processingFeePoisha: number;
};
export type EarningsAmounts = {
  grossPoisha: number;
  shopDiscountPoisha: number;
  platformFundingPoisha: number;
  deliveryFeesPoisha: number;
  processingFeePoisha: number;
  commissionPoisha: number;
  customerTotalPoisha: number;
  collectedPoisha: number;
  refundPoisha: number;
  refundRecordedPoisha: number;
  reversalPoisha: number;
  adjustmentPoisha: number;
  netPoisha: number;
};
export type PayoutSnapshot = {
  orderId: string;
  parcelId: string;
  shopName: string;
  paymentMethod: string;
  paymentReference: string | null;
  eligibleAt: string;
  amounts: EarningsAmounts;
};

export const codCollections = finance.table("cod_collections", {
  id: uuid().defaultRandom().primaryKey(),
  parcelId: uuid("parcel_id").references(() => subOrders.id, { onDelete: "cascade" }),
  provider: text().notNull(),
  reference: text().notNull(),
  amountPoisha: money("amount_poisha").notNull(),
  recordedAt: time("recorded_at").notNull().defaultNow(),
  matchedAt: time("matched_at"),
  actorId: uuid("actor_id").notNull()
}, table => [unique().on(table.provider, table.reference), index().on(table.parcelId), check("cod_positive", sql`${table.amountPoisha} > 0`)]);

export const adjustments = finance.table("adjustments", {
  id: uuid().defaultRandom().primaryKey(),
  parcelId: uuid("parcel_id").notNull().references(() => subOrders.id, { onDelete: "cascade" }),
  reference: text().notNull().unique(),
  amountPoisha: money("amount_poisha").notNull(),
  reason: text().notNull(),
  actorId: uuid("actor_id").notNull(),
  createdAt: time("created_at").notNull().defaultNow()
}, table => [index().on(table.parcelId), check("adjustment_nonzero", sql`${table.amountPoisha} <> 0`)]);

export const exceptionReviews = finance.table("payment_exception_reviews", {
  exceptionId: uuid("exception_id").primaryKey().references(() => paymentExceptions.id, { onDelete: "cascade" }),
  note: text().notNull(),
  actorId: uuid("actor_id").notNull(),
  reviewedAt: time("reviewed_at").notNull().defaultNow()
});

export const payoutRuns = finance.table("payout_runs", {
  id: uuid().defaultRandom().primaryKey(),
  // Dhaka calendar date of the weekly cutoff (exclusive end of the period).
  cutoff: text().notNull().unique(),
  periodStart: text("period_start").notNull(),
  preparedAt: time("prepared_at").notNull().defaultNow(),
  actorId: uuid("actor_id").notNull()
});

export const payoutEntries = finance.table("payout_entries", {
  parcelId: uuid("parcel_id").primaryKey().references(() => subOrders.id, { onDelete: "cascade" }),
  runId: uuid("run_id").notNull().references(() => payoutRuns.id, { onDelete: "cascade" }),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  snapshot: jsonb().$type<PayoutSnapshot>().notNull()
}, table => [index().on(table.runId), index().on(table.shopId)]);

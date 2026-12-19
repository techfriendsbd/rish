import { sql } from "drizzle-orm";
import { bigint, check, index, integer, jsonb, pgSchema, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts } from "./identity-schema.ts";
import { marketplaceSettings } from "./backoffice-schema.ts";
import { offers } from "./catalog-schema.ts";
import { shops } from "./vendor-schema.ts";
import type { SettlementSnapshot } from "./finance-schema.ts";
import type { StoredCartLine } from "./cart-schema.ts";

export type DeliveryAddress = {
  name: string; email: string; phone: string; division: string; district: string; area: string; addressLine: string;
};
export type OrderLine = StoredCartLine & { variantId: string };
export type ParcelAmounts = {
  subtotalPoisha: number; standardFeePoisha: number | null; expressPoisha: number; codPoisha: number;
  shopDiscountPoisha: number; platformDiscountPoisha: number; promotionPoisha: number; totalPoisha: number | null;
};
export type DeliveryDates = [string, string];
export const orderSchema = pgSchema("rish_order");
const time = (name: string) => timestamp(name, { withTimezone: true });
const amount = (name: string) => bigint(name, { mode: "number" });

export const checkoutQuotes = orderSchema.table("quotes", {
  id: uuid().defaultRandom().primaryKey(),
  ownerKey: text("owner_key").notNull(),
  request: jsonb().notNull(),
  fingerprint: text().notNull(),
  expiresAt: time("expires_at").notNull()
}, table => [index().on(table.expiresAt)]);

export const orderStatus = orderSchema.enum("order_status", ["pending_payment", "placed", "payment_expired"]);
export const parcelState = orderSchema.enum("parcel_state", ["awaiting_confirmation", "confirmed", "packed", "shipped", "delivered", "cancelled", "return_requested", "return_approved", "return_declined", "returned"]);
export type ParcelState = (typeof parcelState.enumValues)[number];
export const orders = orderSchema.table("orders", {
  id: uuid().defaultRandom().primaryKey(),
  quoteId: uuid("quote_id").notNull().unique(),
  settingsVersionId: uuid("settings_version_id").references(() => marketplaceSettings.id),
  accountId: uuid("account_id").references(() => accounts.id, { onDelete: "set null" }),
  ownerKey: text("owner_key").notNull(),
  source: text().$type<"cart" | "buy-now">().notNull(),
  status: orderStatus().notNull(),
  address: jsonb().$type<DeliveryAddress>().notNull(),
  speed: text().$type<"standard" | "express">().notNull(),
  paymentMethod: text("payment_method").notNull(),
  vouchers: jsonb().$type<string[]>().notNull(),
  amounts: jsonb().$type<ParcelAmounts>().notNull(),
  totalPoisha: amount("total_poisha").notNull(),
  locale: text().$type<"en" | "bn">().notNull().default("en"),
  currency: text().notNull().default("BDT"),
  holdExpiresAt: time("hold_expires_at"),
  createdAt: time("created_at").defaultNow().notNull()
}, table => [index().on(table.ownerKey, table.createdAt), index().on(table.holdExpiresAt).where(sql`${table.status} = 'pending_payment'`),
  check("order_total_nonnegative", sql`${table.totalPoisha} >= 0`)]);

export const subOrders = orderSchema.table("sub_orders", {
  id: uuid().defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  shopName: text("shop_name").notNull(),
  status: orderStatus().notNull(),
  address: jsonb().$type<DeliveryAddress>().notNull(),
  lines: jsonb().$type<OrderLine[]>().notNull(),
  amounts: jsonb().$type<ParcelAmounts>().notNull(),
  totalPoisha: amount("total_poisha").notNull(),
  deliveryDates: jsonb("delivery_dates").$type<DeliveryDates>().notNull(),
  fulfillmentState: parcelState("fulfillment_state").notNull().default("awaiting_confirmation"),
  tracking: jsonb().$type<{ courier: string; number: string; url?: string; labelUrl?: string; adapter: string }>(),
  shippedAt: time("shipped_at"),
  deliveredAt: time("delivered_at"),
  returnWindowDays: integer("return_window_days").notNull().default(7),
  exception: text(),
  changedAt: time("changed_at"),
  settlementSnapshot: jsonb("settlement_snapshot").$type<SettlementSnapshot>()
}, table => [index().on(table.orderId), index().on(table.shopId), check("parcel_total_nonnegative", sql`${table.totalPoisha} >= 0`)]);

export const reservationStatus = orderSchema.enum("reservation_status", ["held", "committed", "released"]);
export const stockReservations = orderSchema.table("stock_reservations", {
  id: uuid().defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  quantity: integer().notNull(),
  status: reservationStatus().notNull(),
  expiresAt: time("expires_at"),
  releasedAt: time("released_at")
}, table => [index().on(table.orderId), check("reservation_positive", sql`${table.quantity} > 0`)]);

export const paymentStatus = orderSchema.enum("payment_status", ["pending", "paid", "failed", "cancelled", "expired"]);
export const paymentAttempts = orderSchema.table("payment_attempts", {
  id: uuid().defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  reference: uuid().defaultRandom().notNull().unique(),
  method: text().notNull(),
  status: paymentStatus().notNull().default("pending"),
  amountPoisha: amount("amount_poisha").notNull(),
  currency: text().notNull().default("BDT"),
  sessionUrl: text("session_url"),
  sessionKey: text("session_key"),
  validatedAt: time("validated_at"),
  validationId: text("validation_id").unique(),
  bankTransactionId: text("bank_transaction_id").unique(),
  gatewayMethod: text("gateway_method"),
  createdAt: time("created_at").defaultNow().notNull()
}, table => [index().on(table.orderId), check("payment_nonnegative", sql`${table.amountPoisha} >= 0`)]);

export const paymentExceptions = orderSchema.table("payment_exceptions", {
  id: uuid().defaultRandom().primaryKey(),
  attemptId: uuid("attempt_id").references(() => paymentAttempts.id, { onDelete: "cascade" }),
  fingerprint: text().notNull().unique(),
  reason: text().notNull(),
  reference: text().notNull(),
  validationId: text("validation_id"),
  observation: jsonb().$type<{ status?: string; amountPoisha?: number | null; currency?: string; reference?: string; bankTransactionId?: string }>().notNull(),
  createdAt: time("created_at").defaultNow().notNull()
}, table => [index().on(table.attemptId)]);


export const orderAccess = orderSchema.table("order_access", {
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  ownerKey: text("owner_key").notNull(),
  createdAt: time("created_at").notNull().defaultNow()
}, table => [primaryKey({ columns: [table.orderId, table.ownerKey] }), index().on(table.ownerKey)]);

// Immutable parcel transitions also form the finance consumer's event stream.
export const parcelEvents = orderSchema.table("parcel_events", {
  id: uuid().defaultRandom().primaryKey(),
  parcelId: uuid("parcel_id").notNull().references(() => subOrders.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  kind: text().notNull(),
  before: parcelState("before").notNull(),
  after: parcelState("after").notNull(),
  actorType: text("actor_type").notNull(),
  reasonCode: text("reason_code").$type<"cod_refusal">(),
  actorId: text("actor_id").notNull(),
  reason: text(),
  amountPoisha: amount("amount_poisha"),
  createdAt: time("created_at").notNull().defaultNow()
}, table => [index().on(table.parcelId, table.createdAt), index().on(table.createdAt, table.id)]);

export const parcelRefunds = orderSchema.table("parcel_refunds", {
  parcelId: uuid("parcel_id").primaryKey().references(() => subOrders.id, { onDelete: "cascade" }),
  amountPoisha: amount("amount_poisha").notNull(),
  method: text().notNull(),
  status: text().$type<"pending" | "approved" | "recorded">().notNull().default("pending"),
  reference: text(),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow()
}, table => [check("refund_nonnegative", sql`${table.amountPoisha} >= 0`)]);

export const purchaseReviews = orderSchema.table("purchase_reviews", {
  parcelId: uuid("parcel_id").notNull().references(() => subOrders.id, { onDelete: "cascade" }),
  offerId: uuid("offer_id").notNull(),
  productId: uuid("product_id").notNull(),
  shopId: uuid("shop_id").notNull(),
  rating: smallint().notNull(),
  body: text().notNull(),
  createdAt: time("created_at").notNull().defaultNow()
}, table => [primaryKey({ columns: [table.parcelId, table.offerId] }), index().on(table.productId),
  check("review_rating", sql`${table.rating} between 1 and 5`)]);

export const supportCases = orderSchema.table("support_cases", {
  id: uuid().defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  parcelId: uuid("parcel_id").references(() => subOrders.id, { onDelete: "cascade" }),
  subject: text().notNull(),
  status: text().$type<"open" | "resolved">().notNull().default("open"),
  ownerId: uuid("owner_id"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow()
}, table => [index().on(table.orderId), index().on(table.ownerId)]);

export const supportEvents = orderSchema.table("support_events", {
  id: uuid().defaultRandom().primaryKey(),
  caseId: uuid("case_id").notNull().references(() => supportCases.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").notNull(),
  actorLabel: text("actor_label").notNull(),
  kind: text().notNull(),
  note: text().notNull(),
  createdAt: time("created_at").notNull().defaultNow()
}, table => [index().on(table.caseId, table.createdAt)]);

export const fulfillmentNotices = orderSchema.table("fulfillment_notices", {
  eventId: uuid("event_id").primaryKey().references(() => parcelEvents.id, { onDelete: "cascade" }),
  phone: text().notNull(),
  locale: text().$type<"en" | "bn">().notNull(),
  message: text().notNull(),
  sentAt: time("sent_at"),
  attempts: integer().notNull().default(0),
  nextAttemptAt: time("next_attempt_at").notNull().defaultNow()
}, table => [index().on(table.nextAttemptAt).where(sql`${table.sentAt} is null`)]);

import { sql } from "drizzle-orm";
import { bigint, check, index, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts } from "./identity-schema.ts";
import { offers } from "./catalog-schema.ts";
import { shops } from "./vendor-schema.ts";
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
export const orders = orderSchema.table("orders", {
  id: uuid().defaultRandom().primaryKey(),
  quoteId: uuid("quote_id").notNull().unique(),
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
  deliveryDates: jsonb("delivery_dates").$type<DeliveryDates>().notNull()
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

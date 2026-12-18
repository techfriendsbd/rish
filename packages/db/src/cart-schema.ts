import { sql } from "drizzle-orm";
import { check, index, jsonb, pgSchema, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts } from "./identity-schema.ts";

export type StoredCartLine = {
  offerId: string;
  productId: string;
  name: string;
  variant: string;
  shopId: string;
  shopName: string;
  quantity: number;
  pricePoisha: number;
};
export type StoredMergeLine = Pick<StoredCartLine, "offerId" | "name" | "variant" | "shopName"> & {
  added: number;
  requested: number;
  available: number;
  unavailable: boolean;
  capped: boolean;
  full: boolean;
};

export const cartSchema = pgSchema("rish_cart");
export const carts = cartSchema.table("carts", {
  id: uuid().defaultRandom().primaryKey(),
  accountId: uuid("account_id").unique().references(() => accounts.id, { onDelete: "cascade" }),
  guestId: uuid("guest_id").unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  mergedAt: timestamp("merged_at", { withTimezone: true }),
  lines: jsonb().$type<StoredCartLine[]>().notNull().default([]),
  options: jsonb().$type<{ area?: string; speed?: "standard" | "express"; payment?: "online" | "cod" | "bkash" | "nagad" | "rocket" | "card"; vouchers?: string[] }>().notNull().default({}),
  mergeNotice: jsonb("merge_notice").$type<StoredMergeLine[]>().notNull().default([])
}, table => [
  check("cart_owner", sql`(${table.accountId} is not null and ${table.guestId} is null and ${table.expiresAt} is null and ${table.mergedAt} is null) or (${table.accountId} is null and ${table.guestId} is not null and ${table.expiresAt} is not null)`),
  index().on(table.expiresAt).where(sql`${table.expiresAt} is not null`)
]);

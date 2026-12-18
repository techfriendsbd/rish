import { sql } from "drizzle-orm";
import { check, customType, foreignKey, index, integer, jsonb, pgSchema, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { shops } from "./vendor-schema.ts";
import { staffAccounts } from "./backoffice-schema.ts";

export type LocalizedLabel = { en: string; bn: string };
export type SpecValue = string | number | boolean;
export type SpecValues = Record<string, SpecValue>;
export type SpecField = {
  key: string;
  label: LocalizedLabel;
  group: LocalizedLabel;
  type: "text" | "number" | "boolean" | "choice";
  unit: string;
  required: boolean;
  keySpec: boolean;
  help: LocalizedLabel;
  synonyms: string[];
  options: string[];
};
export type ContextRule = {
  field: string;
  context: "search" | "filter" | "serviceArea" | "power" | "savedSize";
  value: SpecValue;
  label: LocalizedLabel;
};
export type SpecTemplate = { fields: SpecField[]; rules: ContextRule[]; synonyms: string[] };
export const catalog = pgSchema("rish_catalog");
export const listingStatus = catalog.enum("listing_status", ["pending", "approved", "declined", "unpublished"]);
export const reportStatus = catalog.enum("report_status", ["open", "resolved", "dismissed"]);
const time = (name: string) => timestamp(name, { withTimezone: true });

export const categories = catalog.table("categories", {
  id: uuid().defaultRandom().primaryKey(),
  parentId: uuid("parent_id"),
  name: jsonb().$type<LocalizedLabel>().notNull(),
  slug: text().unique().notNull(),
  template: jsonb().$type<SpecTemplate>().notNull(),
  revision: integer().default(1).notNull()
}, table => [index().on(table.parentId), foreignKey({ columns: [table.parentId], foreignColumns: [table.id] })]);

export const brands = catalog.table("brands", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  slug: text().unique().notNull()
});

export const products = catalog.table("products", {
  id: uuid().defaultRandom().primaryKey(),
  categoryId: uuid("category_id").notNull().references(() => categories.id),
  brandId: uuid("brand_id").references(() => brands.id),
  name: text().notNull(),
  createdAt: time("created_at").defaultNow().notNull()
}, table => [index().on(table.categoryId)]);

export const variants = catalog.table("variants", {
  id: uuid().defaultRandom().primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id),
  name: text().notNull(),
  brandSpecs: jsonb("brand_specs").$type<SpecValues>().default({}).notNull(),
  verificationSource: text("verification_source")
}, table => [unique().on(table.productId, table.name)]);

export const offers = catalog.table("offers", {
  id: uuid().defaultRandom().primaryKey(),
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  variantId: uuid("variant_id").notNull().references(() => variants.id),
  sku: text().notNull(),
  pricePoisha: integer("price_poisha").notNull(),
  vendorSpecs: jsonb("vendor_specs").$type<SpecValues>().notNull(),
  status: listingStatus().default("pending").notNull(),
  reason: text(),
  revision: integer().default(1).notNull(),
  createdAt: time("created_at").defaultNow().notNull(),
  updatedAt: time("updated_at").defaultNow().notNull()
}, table => [
  unique().on(table.shopId, table.variantId), unique().on(table.shopId, table.sku),
  check("positive_price", sql`${table.pricePoisha} > 0`), index().on(table.variantId, table.status)
]);

const bytes = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
export const offerPhotos = catalog.table("offer_photos", {
  id: uuid().defaultRandom().primaryKey(),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  name: text().notNull(),
  mime: text().notNull(),
  content: bytes("content").notNull(),
  createdAt: time("created_at").defaultNow().notNull()
}, table => [index().on(table.offerId, table.createdAt)]);

export const inventory = catalog.table("inventory", {
  offerId: uuid("offer_id").primaryKey().references(() => offers.id),
  quantity: integer().notNull()
}, table => [check("nonnegative_inventory", sql`${table.quantity} >= 0`)]);

export const listingEvents = catalog.table("listing_events", {
  id: uuid().defaultRandom().primaryKey(),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  actorId: uuid("actor_id").references(() => staffAccounts.accountId),
  actorLabel: text("actor_label"),
  status: listingStatus().notNull(),
  reason: text(),
  revision: integer().notNull(),
  occurredAt: time("occurred_at").defaultNow().notNull()
}, table => [index().on(table.offerId, table.occurredAt)]);

export const specReports = catalog.table("spec_reports", {
  id: uuid().defaultRandom().primaryKey(),
  offerId: uuid("offer_id").notNull().references(() => offers.id),
  field: text().notNull(),
  source: text().notNull(),
  reporterId: uuid("reporter_id").notNull(),
  reportedValue: jsonb("reported_value").$type<SpecValue>(),
  reason: text().notNull(),
  status: reportStatus().default("open").notNull(),
  decisionReason: text("decision_reason"),
  createdAt: time("created_at").defaultNow().notNull(),
  decidedAt: time("decided_at"),
  actorId: uuid("actor_id").references(() => staffAccounts.accountId)
}, table => [
  index().on(table.status, table.createdAt),
  uniqueIndex().on(table.reporterId, table.offerId, table.field, table.source).where(sql`${table.status} = 'open'`),
  index().on(table.reporterId, table.createdAt)
]);

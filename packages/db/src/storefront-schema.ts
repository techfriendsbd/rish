import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgSchema, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { products, type LocalizedLabel } from "./catalog-schema.ts";
import { shops } from "./vendor-schema.ts";

export const storefront = pgSchema("rish_storefront");
export const campaignKind = storefront.enum("campaign_kind", ["hero", "flash"]);
const time = (name: string) => timestamp(name, { withTimezone: true });

export const campaigns = storefront.table("campaigns", {
  id: uuid().defaultRandom().primaryKey(),
  kind: campaignKind().notNull(),
  title: jsonb().$type<LocalizedLabel>().notNull(),
  description: jsonb().$type<LocalizedLabel>().notNull(),
  startsAt: time("starts_at").notNull(),
  endsAt: time("ends_at").notNull(),
  published: boolean().default(false).notNull(),
  fixture: boolean().default(false).notNull(),
  revision: integer().default(1).notNull()
}, table => [
  check("campaign_window", sql`${table.startsAt} < ${table.endsAt}`),
  index().on(table.startsAt, table.endsAt).where(sql`${table.published}`)
]);

export const campaignProducts = storefront.table("campaign_products", {
  campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  position: smallint().default(0).notNull()
}, table => [primaryKey({ columns: [table.campaignId, table.productId] })]);

export const productDiscovery = storefront.table("product_discovery", {
  productId: uuid("product_id").primaryKey().references(() => products.id, { onDelete: "cascade" }),
  views: integer().default(0).notNull(),
  ratingHundredths: smallint("rating_hundredths"),
  ratingCount: integer("rating_count").default(0).notNull()
}, table => [
  check("discovery_views", sql`${table.views} >= 0`),
  check("discovery_rating", sql`(${table.ratingCount} = 0 and ${table.ratingHundredths} is null)
    or (${table.ratingCount} > 0 and ${table.ratingHundredths} is not null and ${table.ratingHundredths} between 100 and 500)`)
]);

export const shippingOrigins = storefront.table("shipping_origins", {
  slug: text().primaryKey(),
  name: jsonb().$type<LocalizedLabel>().notNull()
});

export const shopOrigins = storefront.table("shop_origins", {
  shopId: uuid("shop_id").primaryKey().references(() => shops.id, { onDelete: "cascade" }),
  origin: text().notNull().references(() => shippingOrigins.slug)
});

// Populated by the verified review and fulfillment aggregation workflows.
export const shopPerformance = storefront.table("shop_performance", {
  shopId: uuid("shop_id").primaryKey().references(() => shops.id, { onDelete: "cascade" }),
  ratingHundredths: smallint("rating_hundredths"),
  onTimeDispatchBasisPoints: integer("on_time_dispatch_basis_points")
}, table => [
  check("shop_rating_range", sql`${table.ratingHundredths} between 100 and 500`),
  check("shop_dispatch_range", sql`${table.onTimeDispatchBasisPoints} between 0 and 10000`)
]);

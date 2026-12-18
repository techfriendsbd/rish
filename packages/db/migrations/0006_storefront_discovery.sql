CREATE SCHEMA "rish_storefront";
--> statement-breakpoint
CREATE TYPE "rish_storefront"."campaign_kind" AS ENUM('hero', 'flash');--> statement-breakpoint
CREATE TABLE "rish_storefront"."campaign_products" (
	"campaign_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "campaign_products_campaign_id_product_id_pk" PRIMARY KEY("campaign_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "rish_storefront"."campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "rish_storefront"."campaign_kind" NOT NULL,
	"title" jsonb NOT NULL,
	"description" jsonb NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"fixture" boolean DEFAULT false NOT NULL,
	CONSTRAINT "campaign_window" CHECK ("rish_storefront"."campaigns"."starts_at" < "rish_storefront"."campaigns"."ends_at")
);
--> statement-breakpoint
CREATE TABLE "rish_storefront"."product_discovery" (
	"product_id" uuid PRIMARY KEY NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"rating_hundredths" smallint,
	"rating_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "discovery_views" CHECK ("rish_storefront"."product_discovery"."views" >= 0),
	CONSTRAINT "discovery_rating" CHECK (("rish_storefront"."product_discovery"."rating_count" = 0 and "rish_storefront"."product_discovery"."rating_hundredths" is null)
    or ("rish_storefront"."product_discovery"."rating_count" > 0 and "rish_storefront"."product_discovery"."rating_hundredths" is not null and "rish_storefront"."product_discovery"."rating_hundredths" between 100 and 500))
);
--> statement-breakpoint
CREATE TABLE "rish_storefront"."shipping_origins" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_storefront"."shop_origins" (
	"shop_id" uuid PRIMARY KEY NOT NULL,
	"origin" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rish_storefront"."campaign_products" ADD CONSTRAINT "campaign_products_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "rish_storefront"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_storefront"."campaign_products" ADD CONSTRAINT "campaign_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "rish_catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_storefront"."product_discovery" ADD CONSTRAINT "product_discovery_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "rish_catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_storefront"."shop_origins" ADD CONSTRAINT "shop_origins_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "rish_vendor"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_storefront"."shop_origins" ADD CONSTRAINT "shop_origins_origin_shipping_origins_slug_fk" FOREIGN KEY ("origin") REFERENCES "rish_storefront"."shipping_origins"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_starts_at_ends_at_index" ON "rish_storefront"."campaigns" USING btree ("starts_at","ends_at") WHERE "rish_storefront"."campaigns"."published";
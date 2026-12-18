CREATE SCHEMA "rish_catalog";
--> statement-breakpoint
CREATE TYPE "rish_catalog"."listing_status" AS ENUM('pending', 'approved', 'declined', 'unpublished');--> statement-breakpoint
CREATE TYPE "rish_catalog"."report_status" AS ENUM('open', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TABLE "rish_catalog"."brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	CONSTRAINT "brands_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"name" jsonb NOT NULL,
	"slug" text NOT NULL,
	"template" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."inventory" (
	"offer_id" uuid PRIMARY KEY NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "nonnegative_inventory" CHECK ("rish_catalog"."inventory"."quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."listing_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"actor_id" uuid,
	"actor_label" text,
	"status" "rish_catalog"."listing_status" NOT NULL,
	"reason" text,
	"revision" integer NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."offer_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"price_poisha" integer NOT NULL,
	"vendor_specs" jsonb NOT NULL,
	"status" "rish_catalog"."listing_status" DEFAULT 'pending' NOT NULL,
	"reason" text,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offers_shop_id_variant_id_unique" UNIQUE("shop_id","variant_id"),
	CONSTRAINT "offers_shop_id_sku_unique" UNIQUE("shop_id","sku"),
	CONSTRAINT "positive_price" CHECK ("rish_catalog"."offers"."price_poisha" > 0)
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"brand_id" uuid,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."spec_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"field" text NOT NULL,
	"source" text NOT NULL,
	"reporter_id" uuid NOT NULL,
	"reported_value" jsonb,
	"reason" text NOT NULL,
	"status" "rish_catalog"."report_status" DEFAULT 'open' NOT NULL,
	"decision_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"actor_id" uuid
);
--> statement-breakpoint
CREATE TABLE "rish_catalog"."variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"brand_specs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"verification_source" text,
	CONSTRAINT "variants_product_id_name_unique" UNIQUE("product_id","name")
);
--> statement-breakpoint
ALTER TABLE "rish_vendor"."shops" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rish_vendor"."shops" ADD COLUMN "suspension_reason" text;--> statement-breakpoint
ALTER TABLE "rish_catalog"."categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "rish_catalog"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."inventory" ADD CONSTRAINT "inventory_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "rish_catalog"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."listing_events" ADD CONSTRAINT "listing_events_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "rish_catalog"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."listing_events" ADD CONSTRAINT "listing_events_actor_id_staff_accounts_account_id_fk" FOREIGN KEY ("actor_id") REFERENCES "rish_backoffice"."staff_accounts"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."offer_photos" ADD CONSTRAINT "offer_photos_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "rish_catalog"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."offers" ADD CONSTRAINT "offers_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "rish_vendor"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."offers" ADD CONSTRAINT "offers_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "rish_catalog"."variants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "rish_catalog"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."products" ADD CONSTRAINT "products_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "rish_catalog"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."spec_reports" ADD CONSTRAINT "spec_reports_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "rish_catalog"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."spec_reports" ADD CONSTRAINT "spec_reports_actor_id_staff_accounts_account_id_fk" FOREIGN KEY ("actor_id") REFERENCES "rish_backoffice"."staff_accounts"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_catalog"."variants" ADD CONSTRAINT "variants_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "rish_catalog"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_parent_id_index" ON "rish_catalog"."categories" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "listing_events_offer_id_occurred_at_index" ON "rish_catalog"."listing_events" USING btree ("offer_id","occurred_at");--> statement-breakpoint
CREATE INDEX "offer_photos_offer_id_created_at_index" ON "rish_catalog"."offer_photos" USING btree ("offer_id","created_at");--> statement-breakpoint
CREATE INDEX "offers_variant_id_status_index" ON "rish_catalog"."offers" USING btree ("variant_id","status");--> statement-breakpoint
CREATE INDEX "products_category_id_index" ON "rish_catalog"."products" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "spec_reports_status_created_at_index" ON "rish_catalog"."spec_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "spec_reports_reporter_id_offer_id_field_source_index" ON "rish_catalog"."spec_reports" USING btree ("reporter_id","offer_id","field","source") WHERE "rish_catalog"."spec_reports"."status" = 'open';--> statement-breakpoint
CREATE INDEX "spec_reports_reporter_id_created_at_index" ON "rish_catalog"."spec_reports" USING btree ("reporter_id","created_at");
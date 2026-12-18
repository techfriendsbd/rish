CREATE TYPE "rish_order"."parcel_state" AS ENUM('awaiting_confirmation', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'return_requested', 'return_approved', 'return_declined', 'returned');--> statement-breakpoint
CREATE TABLE "rish_order"."fulfillment_notices" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"phone" text NOT NULL,
	"locale" text NOT NULL,
	"message" text NOT NULL,
	"sent_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_order"."order_access" (
	"order_id" uuid NOT NULL,
	"owner_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_access_order_id_owner_key_pk" PRIMARY KEY("order_id","owner_key")
);
--> statement-breakpoint
CREATE TABLE "rish_order"."parcel_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parcel_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"before" "rish_order"."parcel_state" NOT NULL,
	"after" "rish_order"."parcel_state" NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text NOT NULL,
	"reason" text,
	"amount_poisha" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_order"."parcel_refunds" (
	"parcel_id" uuid PRIMARY KEY NOT NULL,
	"amount_poisha" bigint NOT NULL,
	"method" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refund_nonnegative" CHECK ("rish_order"."parcel_refunds"."amount_poisha" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rish_order"."purchase_reviews" (
	"parcel_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_reviews_parcel_id_offer_id_pk" PRIMARY KEY("parcel_id","offer_id"),
	CONSTRAINT "review_rating" CHECK ("rish_order"."purchase_reviews"."rating" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "rish_order"."support_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"parcel_id" uuid,
	"subject" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"owner_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_order"."support_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_label" text NOT NULL,
	"kind" text NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rish_order"."orders" ADD COLUMN "locale" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "fulfillment_state" "rish_order"."parcel_state" DEFAULT 'awaiting_confirmation' NOT NULL;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "tracking" jsonb;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "shipped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "return_window_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "exception" text;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rish_order"."fulfillment_notices" ADD CONSTRAINT "fulfillment_notices_event_id_parcel_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "rish_order"."parcel_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."order_access" ADD CONSTRAINT "order_access_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "rish_order"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."parcel_events" ADD CONSTRAINT "parcel_events_parcel_id_sub_orders_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "rish_order"."sub_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."parcel_events" ADD CONSTRAINT "parcel_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "rish_order"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."parcel_events" ADD CONSTRAINT "parcel_events_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "rish_vendor"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."parcel_refunds" ADD CONSTRAINT "parcel_refunds_parcel_id_sub_orders_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "rish_order"."sub_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."purchase_reviews" ADD CONSTRAINT "purchase_reviews_parcel_id_sub_orders_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "rish_order"."sub_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."support_cases" ADD CONSTRAINT "support_cases_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "rish_order"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."support_cases" ADD CONSTRAINT "support_cases_parcel_id_sub_orders_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "rish_order"."sub_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."support_events" ADD CONSTRAINT "support_events_case_id_support_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "rish_order"."support_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fulfillment_notices_next_attempt_at_index" ON "rish_order"."fulfillment_notices" USING btree ("next_attempt_at") WHERE "rish_order"."fulfillment_notices"."sent_at" is null;--> statement-breakpoint
CREATE INDEX "order_access_owner_key_index" ON "rish_order"."order_access" USING btree ("owner_key");--> statement-breakpoint
CREATE INDEX "parcel_events_parcel_id_created_at_index" ON "rish_order"."parcel_events" USING btree ("parcel_id","created_at");--> statement-breakpoint
CREATE INDEX "parcel_events_created_at_id_index" ON "rish_order"."parcel_events" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "purchase_reviews_product_id_index" ON "rish_order"."purchase_reviews" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "support_cases_order_id_index" ON "rish_order"."support_cases" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "support_cases_owner_id_index" ON "rish_order"."support_cases" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "support_events_case_id_created_at_index" ON "rish_order"."support_events" USING btree ("case_id","created_at");
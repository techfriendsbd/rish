CREATE SCHEMA "rish_finance";
--> statement-breakpoint
CREATE TABLE "rish_finance"."adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parcel_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"amount_poisha" bigint NOT NULL,
	"reason" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adjustments_reference_unique" UNIQUE("reference"),
	CONSTRAINT "adjustment_nonzero" CHECK ("rish_finance"."adjustments"."amount_poisha" <> 0)
);
--> statement-breakpoint
CREATE TABLE "rish_finance"."cod_collections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parcel_id" uuid,
	"provider" text NOT NULL,
	"reference" text NOT NULL,
	"amount_poisha" bigint NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"matched_at" timestamp with time zone,
	"actor_id" uuid NOT NULL,
	CONSTRAINT "cod_collections_provider_reference_unique" UNIQUE("provider","reference"),
	CONSTRAINT "cod_positive" CHECK ("rish_finance"."cod_collections"."amount_poisha" > 0)
);
--> statement-breakpoint
CREATE TABLE "rish_finance"."payment_exception_reviews" (
	"exception_id" uuid PRIMARY KEY NOT NULL,
	"note" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_finance"."payout_entries" (
	"parcel_id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_finance"."payout_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cutoff" text NOT NULL,
	"period_start" text NOT NULL,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid NOT NULL,
	CONSTRAINT "payout_runs_cutoff_unique" UNIQUE("cutoff")
);
--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD COLUMN "settlement_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "rish_finance"."adjustments" ADD CONSTRAINT "adjustments_parcel_id_sub_orders_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "rish_order"."sub_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_finance"."cod_collections" ADD CONSTRAINT "cod_collections_parcel_id_sub_orders_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "rish_order"."sub_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_finance"."payment_exception_reviews" ADD CONSTRAINT "payment_exception_reviews_exception_id_payment_exceptions_id_fk" FOREIGN KEY ("exception_id") REFERENCES "rish_order"."payment_exceptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_finance"."payout_entries" ADD CONSTRAINT "payout_entries_parcel_id_sub_orders_id_fk" FOREIGN KEY ("parcel_id") REFERENCES "rish_order"."sub_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_finance"."payout_entries" ADD CONSTRAINT "payout_entries_run_id_payout_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "rish_finance"."payout_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_finance"."payout_entries" ADD CONSTRAINT "payout_entries_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "rish_vendor"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "adjustments_parcel_id_index" ON "rish_finance"."adjustments" USING btree ("parcel_id");--> statement-breakpoint
CREATE INDEX "cod_collections_parcel_id_index" ON "rish_finance"."cod_collections" USING btree ("parcel_id");--> statement-breakpoint
CREATE INDEX "payout_entries_run_id_index" ON "rish_finance"."payout_entries" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "payout_entries_shop_id_index" ON "rish_finance"."payout_entries" USING btree ("shop_id");
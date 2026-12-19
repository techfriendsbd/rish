CREATE TABLE "rish_backoffice"."marketplace_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"value" jsonb NOT NULL,
	"effective_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_id" uuid NOT NULL,
	"reason" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rish_storefront"."campaigns" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "rish_order"."orders" ADD COLUMN "settings_version_id" uuid;--> statement-breakpoint
CREATE INDEX "marketplace_settings_effective_at_id_index" ON "rish_backoffice"."marketplace_settings" USING btree ("effective_at","id");--> statement-breakpoint
ALTER TABLE "rish_order"."orders" ADD CONSTRAINT "orders_settings_version_id_marketplace_settings_id_fk" FOREIGN KEY ("settings_version_id") REFERENCES "rish_backoffice"."marketplace_settings"("id") ON DELETE no action ON UPDATE no action;
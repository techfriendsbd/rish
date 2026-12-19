CREATE SCHEMA "rish_observability";
--> statement-breakpoint
CREATE TABLE "rish_observability"."commerce_counters" (
	"day" date NOT NULL,
	"operation" text NOT NULL,
	"outcome" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"alert_count" integer DEFAULT 0 NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_counters_day_operation_outcome_pk" PRIMARY KEY("day","operation","outcome")
);
--> statement-breakpoint
CREATE TABLE "rish_observability"."journey_events" (
	"journey_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journey_events_journey_id_stage_pk" PRIMARY KEY("journey_id","stage")
);
--> statement-breakpoint
CREATE TABLE "rish_observability"."journey_orders" (
	"journey_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journey_orders_journey_id_order_id_pk" PRIMARY KEY("journey_id","order_id")
);
--> statement-breakpoint
ALTER TABLE "rish_order"."parcel_events" ADD COLUMN "reason_code" text;--> statement-breakpoint
ALTER TABLE "rish_observability"."journey_orders" ADD CONSTRAINT "journey_orders_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "rish_order"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "journey_events_occurred_at_index" ON "rish_observability"."journey_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "journey_orders_occurred_at_index" ON "rish_observability"."journey_orders" USING btree ("occurred_at");
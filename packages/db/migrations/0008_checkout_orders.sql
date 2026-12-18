CREATE SCHEMA "rish_order";
--> statement-breakpoint
CREATE TYPE "rish_order"."order_status" AS ENUM('pending_payment', 'placed', 'payment_expired');--> statement-breakpoint
CREATE TYPE "rish_order"."payment_status" AS ENUM('pending', 'paid', 'failed', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "rish_order"."reservation_status" AS ENUM('held', 'committed', 'released');--> statement-breakpoint
CREATE TABLE "rish_order"."quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_key" text NOT NULL,
	"request" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_order"."orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quote_id" uuid NOT NULL,
	"account_id" uuid,
	"owner_key" text NOT NULL,
	"source" text NOT NULL,
	"status" "rish_order"."order_status" NOT NULL,
	"address" jsonb NOT NULL,
	"speed" text NOT NULL,
	"payment_method" text NOT NULL,
	"vouchers" jsonb NOT NULL,
	"amounts" jsonb NOT NULL,
	"total_poisha" bigint NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_quote_id_unique" UNIQUE("quote_id"),
	CONSTRAINT "order_total_nonnegative" CHECK ("rish_order"."orders"."total_poisha" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rish_order"."payment_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"reference" uuid DEFAULT gen_random_uuid() NOT NULL,
	"method" text NOT NULL,
	"status" "rish_order"."payment_status" DEFAULT 'pending' NOT NULL,
	"amount_poisha" bigint NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_attempts_reference_unique" UNIQUE("reference"),
	CONSTRAINT "payment_nonnegative" CHECK ("rish_order"."payment_attempts"."amount_poisha" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rish_order"."stock_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" "rish_order"."reservation_status" NOT NULL,
	"expires_at" timestamp with time zone,
	"released_at" timestamp with time zone,
	CONSTRAINT "reservation_positive" CHECK ("rish_order"."stock_reservations"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "rish_order"."sub_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"shop_id" uuid NOT NULL,
	"shop_name" text NOT NULL,
	"status" "rish_order"."order_status" NOT NULL,
	"address" jsonb NOT NULL,
	"lines" jsonb NOT NULL,
	"amounts" jsonb NOT NULL,
	"total_poisha" bigint NOT NULL,
	"delivery_dates" jsonb NOT NULL,
	CONSTRAINT "parcel_total_nonnegative" CHECK ("rish_order"."sub_orders"."total_poisha" >= 0)
);
--> statement-breakpoint
ALTER TABLE "rish_order"."orders" ADD CONSTRAINT "orders_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "rish_auth"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "rish_order"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."stock_reservations" ADD CONSTRAINT "stock_reservations_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "rish_order"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."stock_reservations" ADD CONSTRAINT "stock_reservations_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "rish_catalog"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD CONSTRAINT "sub_orders_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "rish_order"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_order"."sub_orders" ADD CONSTRAINT "sub_orders_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "rish_vendor"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quotes_expires_at_index" ON "rish_order"."quotes" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "orders_owner_key_created_at_index" ON "rish_order"."orders" USING btree ("owner_key","created_at");--> statement-breakpoint
CREATE INDEX "orders_hold_expires_at_index" ON "rish_order"."orders" USING btree ("hold_expires_at") WHERE "rish_order"."orders"."status" = 'pending_payment';--> statement-breakpoint
CREATE INDEX "payment_attempts_order_id_index" ON "rish_order"."payment_attempts" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "stock_reservations_order_id_index" ON "rish_order"."stock_reservations" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "sub_orders_order_id_index" ON "rish_order"."sub_orders" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "sub_orders_shop_id_index" ON "rish_order"."sub_orders" USING btree ("shop_id");--> statement-breakpoint
-- Serialize stock restoration with catalog edits and checkout placement. The worker
-- and request paths can both call this function; a released hold is never credited twice.
CREATE FUNCTION "rish_order"."expire_holds"() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  expired uuid[];
BEGIN
  PERFORM pg_advisory_xact_lock(921704);
  SELECT array_agg(id) INTO expired FROM (
    SELECT id FROM rish_order.orders
    WHERE status = 'pending_payment' AND hold_expires_at <= clock_timestamp()
    ORDER BY hold_expires_at LIMIT 100 FOR UPDATE
  ) AS due;
  IF expired IS NOT NULL THEN
    WITH released AS (
      UPDATE rish_order.stock_reservations SET status = 'released', released_at = clock_timestamp()
      WHERE order_id = ANY(expired) AND status = 'held'
      RETURNING offer_id, quantity
    ), quantities AS (
      SELECT offer_id, sum(quantity)::integer AS quantity FROM released GROUP BY offer_id
    ), restored AS (
      UPDATE rish_catalog.inventory i SET quantity = i.quantity + q.quantity
      FROM quantities q WHERE i.offer_id = q.offer_id RETURNING i.offer_id
    )
    UPDATE rish_catalog.offers o SET revision = revision + 1
    FROM restored r WHERE o.id = r.offer_id;
    UPDATE rish_order.payment_attempts SET status = 'expired' WHERE order_id = ANY(expired) AND status = 'pending';
    UPDATE rish_order.sub_orders SET status = 'payment_expired' WHERE order_id = ANY(expired);
    UPDATE rish_order.orders SET status = 'payment_expired' WHERE id = ANY(expired);
  END IF;
  DELETE FROM rish_order.quotes WHERE expires_at < clock_timestamp() - interval '1 day';
  RETURN coalesce(cardinality(expired), 0);
END;
$$;

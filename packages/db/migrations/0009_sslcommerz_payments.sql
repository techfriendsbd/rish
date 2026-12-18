CREATE TABLE "rish_order"."payment_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid,
	"fingerprint" text NOT NULL,
	"reason" text NOT NULL,
	"reference" text NOT NULL,
	"validation_id" text,
	"observation" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_exceptions_fingerprint_unique" UNIQUE("fingerprint")
);
--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD COLUMN "session_url" text;--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD COLUMN "session_key" text;--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD COLUMN "validated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD COLUMN "validation_id" text;--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD COLUMN "bank_transaction_id" text;--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD COLUMN "gateway_method" text;--> statement-breakpoint
ALTER TABLE "rish_order"."payment_exceptions" ADD CONSTRAINT "payment_exceptions_attempt_id_payment_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "rish_order"."payment_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_exceptions_attempt_id_index" ON "rish_order"."payment_exceptions" USING btree ("attempt_id");--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD CONSTRAINT "payment_attempts_validation_id_unique" UNIQUE("validation_id");--> statement-breakpoint
ALTER TABLE "rish_order"."payment_attempts" ADD CONSTRAINT "payment_attempts_bank_transaction_id_unique" UNIQUE("bank_transaction_id");--> statement-breakpoint
-- Release only the requested unpaid holds. The caller and the expiry worker use
-- the same inventory lock and restoration logic.
CREATE FUNCTION rish_order.release_holds(unpaid uuid[]) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(921704);
  WITH released AS (
    UPDATE rish_order.stock_reservations SET status = 'released', released_at = clock_timestamp()
    WHERE order_id = ANY(unpaid) AND status = 'held'
      AND order_id IN (SELECT id FROM rish_order.orders WHERE status = 'pending_payment')
    RETURNING offer_id, quantity
  ), quantities AS (
    SELECT offer_id, sum(quantity)::integer AS quantity FROM released GROUP BY offer_id
  ), restored AS (
    UPDATE rish_catalog.inventory i SET quantity = i.quantity + q.quantity
    FROM quantities q WHERE i.offer_id = q.offer_id RETURNING i.offer_id
  )
  UPDATE rish_catalog.offers o SET revision = revision + 1
  FROM restored r WHERE o.id = r.offer_id;
  UPDATE rish_order.payment_attempts SET status = 'expired' WHERE order_id = ANY(unpaid) AND status = 'pending';
  UPDATE rish_order.sub_orders SET status = 'payment_expired' WHERE order_id = ANY(unpaid) AND status = 'pending_payment';
  UPDATE rish_order.orders SET status = 'payment_expired' WHERE id = ANY(unpaid) AND status = 'pending_payment';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION rish_order.expire_holds() RETURNS integer LANGUAGE plpgsql AS $$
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
    PERFORM rish_order.release_holds(expired);
  END IF;
  DELETE FROM rish_order.quotes WHERE expires_at < clock_timestamp() - interval '1 day';
  RETURN coalesce(cardinality(expired), 0);
END;
$$;

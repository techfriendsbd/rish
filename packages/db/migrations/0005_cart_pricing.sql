CREATE SCHEMA "rish_cart";
--> statement-breakpoint
CREATE TABLE "rish_cart"."carts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid,
	"guest_id" uuid,
	"expires_at" timestamp with time zone,
	"merged_at" timestamp with time zone,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"merge_notice" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "carts_account_id_unique" UNIQUE("account_id"),
	CONSTRAINT "carts_guest_id_unique" UNIQUE("guest_id"),
	CONSTRAINT "cart_owner" CHECK (("rish_cart"."carts"."account_id" is not null and "rish_cart"."carts"."guest_id" is null and "rish_cart"."carts"."expires_at" is null and "rish_cart"."carts"."merged_at" is null) or ("rish_cart"."carts"."account_id" is null and "rish_cart"."carts"."guest_id" is not null and "rish_cart"."carts"."expires_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "rish_cart"."carts" ADD CONSTRAINT "carts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "rish_auth"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carts_expires_at_index" ON "rish_cart"."carts" USING btree ("expires_at") WHERE "rish_cart"."carts"."expires_at" is not null;
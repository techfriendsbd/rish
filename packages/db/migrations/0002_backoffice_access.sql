CREATE SCHEMA "rish_backoffice";
--> statement-breakpoint
CREATE TYPE "rish_backoffice"."staff_status" AS ENUM('invited', 'active', 'disabled');--> statement-breakpoint
CREATE TABLE "rish_backoffice"."staff_accounts" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"scope" "rish_auth"."scope" DEFAULT 'backoffice' NOT NULL,
	"email" text NOT NULL,
	"status" "rish_backoffice"."staff_status" DEFAULT 'invited' NOT NULL,
	"permissions" text[] DEFAULT '{}' NOT NULL,
	"invitation_hash" text,
	"invitation_expires_at" timestamp with time zone,
	"invitation_issued_at" timestamp with time zone,
	"invitation_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	CONSTRAINT "staff_accounts_email_unique" UNIQUE("email"),
	CONSTRAINT "staff_accounts_invitation_hash_unique" UNIQUE("invitation_hash"),
	CONSTRAINT "staff_scope" CHECK ("rish_backoffice"."staff_accounts"."scope" = 'backoffice')
);
--> statement-breakpoint
CREATE TABLE "rish_backoffice"."audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_account_id" uuid,
	"actor_label" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"target_label" text,
	"before" jsonb,
	"after" jsonb
);
--> statement-breakpoint
CREATE TABLE "rish_backoffice"."challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"challenge" text NOT NULL,
	"account_id" uuid,
	"invitation_hash" text,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_backoffice"."passkeys" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"public_key" text NOT NULL,
	"counter" bigint NOT NULL,
	"transports" text[] NOT NULL,
	CONSTRAINT "passkeys_account_id_unique" UNIQUE("account_id")
);
--> statement-breakpoint
CREATE TABLE "rish_backoffice"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rish_backoffice"."staff_accounts" ADD CONSTRAINT "staff_accounts_account_id_scope_accounts_id_scope_fk" FOREIGN KEY ("account_id","scope") REFERENCES "rish_auth"."accounts"("id","scope") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_backoffice"."challenges" ADD CONSTRAINT "challenges_account_id_staff_accounts_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "rish_backoffice"."staff_accounts"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_backoffice"."passkeys" ADD CONSTRAINT "passkeys_account_id_staff_accounts_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "rish_backoffice"."staff_accounts"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_backoffice"."sessions" ADD CONSTRAINT "sessions_account_id_staff_accounts_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "rish_backoffice"."staff_accounts"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_occurred_at_index" ON "rish_backoffice"."audit" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "audit_target_type_target_id_occurred_at_index" ON "rish_backoffice"."audit" USING btree ("target_type","target_id","occurred_at");--> statement-breakpoint
CREATE INDEX "challenges_expires_at_index" ON "rish_backoffice"."challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "sessions_account_id_index" ON "rish_backoffice"."sessions" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "rish_backoffice"."sessions" USING btree ("expires_at");
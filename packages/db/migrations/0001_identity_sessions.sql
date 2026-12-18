CREATE SCHEMA "rish_auth";
--> statement-breakpoint
CREATE TYPE "rish_auth"."provider" AS ENUM('email', 'google');--> statement-breakpoint
CREATE TYPE "rish_auth"."scope" AS ENUM('customer', 'vendor', 'backoffice');--> statement-breakpoint
CREATE TABLE "rish_auth"."accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" "rish_auth"."scope" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_id_scope_unique" UNIQUE("id","scope")
);
--> statement-breakpoint
CREATE TABLE "rish_auth"."email_challenges" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"scope" "rish_auth"."scope" NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rish_auth"."identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"scope" "rish_auth"."scope" NOT NULL,
	"provider" "rish_auth"."provider" NOT NULL,
	"subject" text NOT NULL,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "identities_scope_provider_subject_unique" UNIQUE("scope","provider","subject"),
	CONSTRAINT "identities_account_id_provider_unique" UNIQUE("account_id","provider")
);
--> statement-breakpoint
CREATE TABLE "rish_auth"."sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"identity_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rish_auth"."identities" ADD CONSTRAINT "identities_account_id_scope_accounts_id_scope_fk" FOREIGN KEY ("account_id","scope") REFERENCES "rish_auth"."accounts"("id","scope") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_auth"."sessions" ADD CONSTRAINT "sessions_identity_id_identities_id_fk" FOREIGN KEY ("identity_id") REFERENCES "rish_auth"."identities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_challenges_email_created_at_index" ON "rish_auth"."email_challenges" USING btree ("email","created_at");--> statement-breakpoint
CREATE INDEX "email_challenges_created_at_index" ON "rish_auth"."email_challenges" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "sessions_identity_id_index" ON "rish_auth"."sessions" USING btree ("identity_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "rish_auth"."sessions" USING btree ("expires_at");
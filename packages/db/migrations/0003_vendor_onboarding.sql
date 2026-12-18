CREATE SCHEMA "rish_vendor";
--> statement-breakpoint
CREATE TYPE "rish_vendor"."application_status" AS ENUM('draft', 'submitted', 'corrections', 'accepted', 'declined');--> statement-breakpoint
CREATE TYPE "rish_vendor"."document_kind" AS ENUM('tin', 'tradeLicense', 'vat');--> statement-breakpoint
CREATE TYPE "rish_vendor"."event_kind" AS ENUM('submitted', 'corrections', 'accepted', 'declined', 'note');--> statement-breakpoint
CREATE TABLE "rish_vendor"."application_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" "rish_vendor"."event_kind" NOT NULL,
	"submission" integer NOT NULL,
	"actor_id" uuid,
	"actor_label" text,
	"reason" text,
	"snapshot" jsonb,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rish_vendor"."applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"scope" "rish_auth"."scope" DEFAULT 'vendor' NOT NULL,
	"email" text NOT NULL,
	"profile" jsonb NOT NULL,
	"status" "rish_vendor"."application_status" DEFAULT 'draft' NOT NULL,
	"submission" integer DEFAULT 0 NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_account_id_unique" UNIQUE("account_id"),
	CONSTRAINT "vendor_scope" CHECK ("rish_vendor"."applications"."scope" = 'vendor')
);
--> statement-breakpoint
CREATE TABLE "rish_vendor"."documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" "rish_vendor"."document_kind" NOT NULL,
	"revision" integer NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"content" "bytea" NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_application_id_kind_revision_unique" UNIQUE("application_id","kind","revision")
);
--> statement-breakpoint
CREATE TABLE "rish_vendor"."shop_memberships" (
	"shop_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_memberships_shop_id_account_id_unique" UNIQUE("shop_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "rish_vendor"."shops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"policies" text DEFAULT '' NOT NULL,
	"pickup_address" text NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"official" boolean DEFAULT false NOT NULL,
	"logo" "bytea",
	"logo_mime" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shops_application_id_unique" UNIQUE("application_id")
);
--> statement-breakpoint
ALTER TABLE "rish_vendor"."application_events" ADD CONSTRAINT "application_events_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "rish_vendor"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_vendor"."application_events" ADD CONSTRAINT "application_events_actor_id_staff_accounts_account_id_fk" FOREIGN KEY ("actor_id") REFERENCES "rish_backoffice"."staff_accounts"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_vendor"."applications" ADD CONSTRAINT "applications_account_id_scope_accounts_id_scope_fk" FOREIGN KEY ("account_id","scope") REFERENCES "rish_auth"."accounts"("id","scope") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_vendor"."documents" ADD CONSTRAINT "documents_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "rish_vendor"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_vendor"."shop_memberships" ADD CONSTRAINT "shop_memberships_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "rish_vendor"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_vendor"."shop_memberships" ADD CONSTRAINT "shop_memberships_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "rish_auth"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rish_vendor"."shops" ADD CONSTRAINT "shops_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "rish_vendor"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_events_application_id_occurred_at_index" ON "rish_vendor"."application_events" USING btree ("application_id","occurred_at");--> statement-breakpoint
CREATE INDEX "applications_status_submitted_at_index" ON "rish_vendor"."applications" USING btree ("status","submitted_at");--> statement-breakpoint
CREATE INDEX "shop_memberships_account_id_index" ON "rish_vendor"."shop_memberships" USING btree ("account_id");
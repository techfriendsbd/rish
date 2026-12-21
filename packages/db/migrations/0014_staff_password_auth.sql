CREATE TABLE "rish_backoffice"."staff_credentials" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"password_window_at" timestamp with time zone,
	"otp_token_hash" text,
	"otp_code_hash" text,
	"otp_expires_at" timestamp with time zone,
	"otp_attempts" integer DEFAULT 0 NOT NULL,
	"otp_sent_at" timestamp with time zone,
	"otp_window_at" timestamp with time zone,
	"otp_send_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rish_backoffice"."staff_credentials" ADD CONSTRAINT "staff_credentials_account_id_staff_accounts_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "rish_backoffice"."staff_accounts"("account_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Existing passkey accounts must enroll a password before returning to BackOffice.
INSERT INTO rish_backoffice.audit (actor_label, action, target_type, target_id, target_label, before, after)
SELECT 'system', 'staff.password_migration', 'staff', account_id::text, email,
  jsonb_build_object('status', status, 'superadmin', email = 'superadming@rish.bd', 'permissions', permissions, 'invitationExpiresAt', invitation_expires_at),
  jsonb_build_object('status', 'invited', 'superadmin', email = 'superadming@rish.bd', 'permissions', permissions, 'invitationExpiresAt', null)
FROM rish_backoffice.staff_accounts
WHERE status = 'active' OR (email = 'superadming@rish.bd' AND status = 'invited');
--> statement-breakpoint
DELETE FROM rish_backoffice.sessions;
--> statement-breakpoint
DELETE FROM rish_backoffice.passkeys;
--> statement-breakpoint
DELETE FROM rish_backoffice.challenges;
--> statement-breakpoint
UPDATE rish_backoffice.staff_accounts
SET status = 'invited', invitation_hash = NULL, invitation_expires_at = NULL, invitation_issued_at = NULL, invitation_sent_at = NULL
WHERE status = 'active' OR (email = 'superadming@rish.bd' AND status = 'invited');

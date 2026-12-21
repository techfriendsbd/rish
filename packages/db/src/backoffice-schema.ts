import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts, identityScope } from "./identity-schema.ts";

export const backoffice = pgSchema("rish_backoffice");
const timestampTz = (name: string) => timestamp(name, { withTimezone: true });
export const staffStatus = backoffice.enum("staff_status", ["invited", "active", "disabled"]);

export const staffAccounts = backoffice.table("staff_accounts", {
  accountId: uuid("account_id").primaryKey(),
  scope: identityScope().default("backoffice").notNull(),
  email: text().unique().notNull(),
  status: staffStatus().default("invited").notNull(),
  permissions: text().array().default([]).notNull(),
  invitationHash: text("invitation_hash").unique(),
  invitationExpiresAt: timestampTz("invitation_expires_at"),
  invitationIssuedAt: timestampTz("invitation_issued_at"),
  invitationSentAt: timestampTz("invitation_sent_at"),
  createdAt: timestampTz("created_at").defaultNow().notNull(),
  activatedAt: timestampTz("activated_at")
}, table => [
  foreignKey({ columns: [table.accountId, table.scope], foreignColumns: [accounts.id, accounts.scope] }),
  check("staff_scope", sql`${table.scope} = 'backoffice'`)
]);

export const staffPasskeys = backoffice.table("passkeys", {
  id: text().primaryKey(),
  accountId: uuid("account_id").notNull().unique().references(() => staffAccounts.accountId),
  publicKey: text("public_key").notNull(),
  counter: bigint({ mode: "number" }).notNull(),
  transports: text().array().notNull()
});

export const staffCredentials = backoffice.table("staff_credentials", {
  accountId: uuid("account_id").primaryKey().references(() => staffAccounts.accountId, { onDelete: "cascade" }),
  passwordHash: text("password_hash").notNull(),
  failedAttempts: integer("failed_attempts").default(0).notNull(),
  passwordWindowAt: timestampTz("password_window_at"),
  otpTokenHash: text("otp_token_hash"),
  otpCodeHash: text("otp_code_hash"),
  otpExpiresAt: timestampTz("otp_expires_at"),
  otpAttempts: integer("otp_attempts").default(0).notNull(),
  otpSentAt: timestampTz("otp_sent_at"),
  otpWindowAt: timestampTz("otp_window_at"),
  otpSendCount: integer("otp_send_count").default(0).notNull()
});

export const staffSessions = backoffice.table("sessions", {
  id: uuid().defaultRandom().primaryKey(),
  accountId: uuid("account_id").notNull().references(() => staffAccounts.accountId),
  expiresAt: timestampTz("expires_at").notNull()
}, table => [index().on(table.accountId), index().on(table.expiresAt)]);

export const staffChallenges = backoffice.table("challenges", {
  id: uuid().defaultRandom().primaryKey(),
  challenge: text().notNull(),
  accountId: uuid("account_id").references(() => staffAccounts.accountId),
  invitationHash: text("invitation_hash"),
  purpose: text().notNull(),
  expiresAt: timestampTz("expires_at").notNull()
}, table => [index().on(table.expiresAt)]);

export type AuditValue = null | boolean | number | string | AuditValue[] | { [key: string]: AuditValue };
export type AuditSnapshot = Record<string, AuditValue>;

export const staffAudit = backoffice.table("audit", {
  id: uuid().defaultRandom().primaryKey(),
  actorAccountId: uuid("actor_account_id"),
  actorLabel: text("actor_label").notNull(),
  occurredAt: timestampTz("occurred_at").defaultNow().notNull(),
  action: text().notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  targetLabel: text("target_label"),
  before: jsonb().$type<AuditSnapshot>(),
  after: jsonb().$type<AuditSnapshot>()
}, table => [index().on(table.occurredAt), index().on(table.targetType, table.targetId, table.occurredAt)]);

// Append-only global marketplace policy versions. Checkout stores the selected version.
export const marketplaceSettings = backoffice.table("marketplace_settings", {
  id: uuid().defaultRandom().primaryKey(),
  value: jsonb().notNull(),
  effectiveAt: timestampTz("effective_at").defaultNow().notNull(),
  actorId: uuid("actor_id").notNull(),
  reason: text().notNull()
}, table => [index().on(table.effectiveAt, table.id)]);

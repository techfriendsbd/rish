import { foreignKey, index, integer, pgSchema, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

export const auth = pgSchema("rish_auth");
export const identityScope = auth.enum("scope", ["customer", "vendor", "backoffice"]);
export const identityProvider = auth.enum("provider", ["email", "google"]);
const timestampTz = (name: string) => timestamp(name, { withTimezone: true });

export const accounts = auth.table("accounts", {
  id: uuid().defaultRandom().primaryKey(),
  scope: identityScope().notNull(),
  createdAt: timestampTz("created_at").defaultNow().notNull()
}, table => [unique().on(table.id, table.scope)]);

export const identities = auth.table("identities", {
  id: uuid().defaultRandom().primaryKey(),
  accountId: uuid("account_id").notNull(),
  scope: identityScope().notNull(),
  provider: identityProvider().notNull(),
  subject: text().notNull(),
  // Google supplies a contact address. Only the email provider uses it as a credential.
  email: text(),
  createdAt: timestampTz("created_at").defaultNow().notNull()
}, table => [
  unique().on(table.scope, table.provider, table.subject),
  unique().on(table.accountId, table.provider),
  foreignKey({ columns: [table.accountId, table.scope], foreignColumns: [accounts.id, accounts.scope] }).onDelete("cascade")
]);

export const sessions = auth.table("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  identityId: uuid("identity_id").notNull().references(() => identities.id, { onDelete: "cascade" }),
  expiresAt: timestampTz("expires_at").notNull()
}, table => [index().on(table.identityId), index().on(table.expiresAt)]);

export const emailChallenges = auth.table("email_challenges", {
  tokenHash: text("token_hash").primaryKey(),
  scope: identityScope().notNull(),
  email: text().notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer().default(0).notNull(),
  createdAt: timestampTz("created_at").defaultNow().notNull(),
  expiresAt: timestampTz("expires_at").notNull(),
  consumedAt: timestampTz("consumed_at")
}, table => [index().on(table.email, table.createdAt), index().on(table.createdAt)]);

import { sql } from "drizzle-orm";
import { boolean, check, customType, foreignKey, index, integer, jsonb, pgSchema, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { accounts, identityScope } from "./identity-schema.ts";
import { staffAccounts } from "./backoffice-schema.ts";

export const vendor = pgSchema("rish_vendor");
const timestampTz = (name: string) => timestamp(name, { withTimezone: true });
const bytes = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
export const applicationStatus = vendor.enum("application_status", ["draft", "submitted", "corrections", "accepted", "declined"]);
export const documentKind = vendor.enum("document_kind", ["tin", "tradeLicense", "vat"]);
export const eventKind = vendor.enum("event_kind", ["submitted", "corrections", "accepted", "declined", "note"]);

export type BusinessProfile = {
  businessName: string;
  vendorType: "independent" | "official";
  contactName: string;
  phone: string;
  address: string;
  payoutMethod: "bank" | "wallet";
  payoutProvider: string;
  payoutAccount: string;
};

export const applications = vendor.table("applications", {
  id: uuid().defaultRandom().primaryKey(),
  accountId: uuid("account_id").unique().notNull(),
  scope: identityScope().default("vendor").notNull(),
  email: text().notNull(),
  profile: jsonb().$type<BusinessProfile>().notNull(),
  status: applicationStatus().default("draft").notNull(),
  submission: integer().default(0).notNull(),
  locale: text().default("en").notNull(),
  submittedAt: timestampTz("submitted_at"),
  createdAt: timestampTz("created_at").defaultNow().notNull(),
  updatedAt: timestampTz("updated_at").defaultNow().notNull()
}, table => [
  foreignKey({ columns: [table.accountId, table.scope], foreignColumns: [accounts.id, accounts.scope] }),
  check("vendor_scope", sql`${table.scope} = 'vendor'`),
  index().on(table.status, table.submittedAt)
]);

// One immutable file per submitted revision and document kind. Uploads in the
// next editable revision replace only that revision's file.
export const documents = vendor.table("documents", {
  id: uuid().defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().references(() => applications.id),
  kind: documentKind().notNull(),
  revision: integer().notNull(),
  name: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  content: bytes("content").notNull(),
  uploadedAt: timestampTz("uploaded_at").defaultNow().notNull()
}, table => [unique().on(table.applicationId, table.kind, table.revision)]);

export const applicationEvents = vendor.table("application_events", {
  id: uuid().defaultRandom().primaryKey(),
  applicationId: uuid("application_id").notNull().references(() => applications.id),
  kind: eventKind().notNull(),
  submission: integer().notNull(),
  actorId: uuid("actor_id").references(() => staffAccounts.accountId),
  actorLabel: text("actor_label"),
  reason: text(),
  // A submission preserves the reviewed business details and exact document IDs.
  snapshot: jsonb().$type<{ profile: BusinessProfile; documentIds: string[] }>(),
  occurredAt: timestampTz("occurred_at").defaultNow().notNull()
}, table => [index().on(table.applicationId, table.occurredAt)]);

export const shops = vendor.table("shops", {
  id: uuid().defaultRandom().primaryKey(),
  applicationId: uuid("application_id").unique().notNull().references(() => applications.id),
  name: text().notNull(),
  description: text().default("").notNull(),
  policies: text().default("").notNull(),
  pickupAddress: text("pickup_address").notNull(),
  verified: boolean().default(true).notNull(),
  official: boolean().default(false).notNull(),
  suspendedAt: timestampTz("suspended_at"),
  suspensionReason: text("suspension_reason"),
  logo: bytes("logo"),
  logoMime: text("logo_mime"),
  createdAt: timestampTz("created_at").defaultNow().notNull()
});

export const shopMemberships = vendor.table("shop_memberships", {
  shopId: uuid("shop_id").notNull().references(() => shops.id),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  grantedAt: timestampTz("granted_at").defaultNow().notNull()
}, table => [unique().on(table.shopId, table.accountId), index().on(table.accountId)]);

import { and, asc, desc, eq, isNull, lte, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDatabase } from "@rish/db";
import { applications, applicationEvents, documents, shops, shopMemberships, type BusinessProfile } from "@rish/db/vendor-schema";
import type { IdentityTransaction } from "../auth/identity-store";
import type { AppSession } from "../auth/contracts";
import type { Locale } from "../i18n";
import { blankProfile, documentPolicy, editable, VendorError, type DocumentKind, type DocumentMetadata, type shopSchema } from "./contracts";
import type { z } from "zod";

export type Applicant = AppSession & { email: string };
type Database = ReturnType<typeof getDatabase>;
type Application = typeof applications.$inferSelect;
type Reader = Database | IdentityTransaction;

const metadata = {
  id: documents.id, kind: documents.kind, name: documents.name, size: documents.size, revision: documents.revision
};

export async function latestDocuments(db: Reader, applicationId: string, revision: number): Promise<DocumentMetadata[]> {
  return db.selectDistinctOn([documents.kind], metadata).from(documents)
    .where(and(eq(documents.applicationId, applicationId), lte(documents.revision, revision)))
    .orderBy(asc(documents.kind), desc(documents.revision));
}

function assertApplicant(session: Applicant) {
  if (session.scope !== "vendor" || session.provider !== "email" || !session.email) throw new VendorError("unauthorized");
}

async function lockEditable(tx: IdentityTransaction, session: Applicant, locale: Locale) {
  assertApplicant(session);
  await tx.insert(applications).values({ accountId: session.accountId, email: session.email, profile: blankProfile, locale })
    .onConflictDoNothing({ target: applications.accountId });
  const [application] = await tx.select().from(applications).where(eq(applications.accountId, session.accountId)).for("update");
  if (!editable(application.status)) throw new VendorError("conflict");
  return application;
}

export async function getOwnApplication(session: Applicant) {
  assertApplicant(session);
  const db = getDatabase();
  const [application] = await db.select().from(applications).where(eq(applications.accountId, session.accountId));
  if (!application) return null;
  const files = await latestDocuments(db, application.id, application.submission + Number(editable(application.status)));
  // Explicit projection: internal notes, reviewer identity and submission snapshots stay staff-only.
  const history = await db.select({
    id: applicationEvents.id, kind: applicationEvents.kind, submission: applicationEvents.submission,
    reason: applicationEvents.reason, occurredAt: applicationEvents.occurredAt
  }).from(applicationEvents).where(and(
    eq(applicationEvents.applicationId, application.id), ne(applicationEvents.kind, "note")
  )).orderBy(asc(applicationEvents.occurredAt), asc(applicationEvents.id));
  return { application, files, history };
}

export async function saveApplication(session: Applicant, profile: BusinessProfile, locale: Locale) {
  return getDatabase().transaction(async tx => {
    const application = await lockEditable(tx, session, locale);
    await tx.update(applications).set({ profile, locale, updatedAt: new Date() }).where(eq(applications.id, application.id));
    return application.id;
  });
}

export type Upload = { name: string; mime: string; content: Buffer };

export async function uploadDocument(session: Applicant, locale: Locale, kind: DocumentKind, file: Upload) {
  return getDatabase().transaction(async tx => {
    const application = await lockEditable(tx, session, locale);
    const revision = application.submission + 1;
    const values = { applicationId: application.id, kind, revision, ...file, size: file.content.length };
    const [document] = await tx.insert(documents).values(values).onConflictDoUpdate({
      target: [documents.applicationId, documents.kind, documents.revision],
      set: { ...file, size: file.content.length, uploadedAt: new Date() }
    }).returning(metadata);
    return document;
  });
}

export async function submitApplication(session: Applicant, profile: BusinessProfile, locale: Locale) {
  return getDatabase().transaction(async tx => {
    const application = await lockEditable(tx, session, locale);
    const submission = application.submission + 1;
    const files = await latestDocuments(tx, application.id, submission);
    const missing = documentPolicy()[profile.vendorType].filter(kind => !files.some(file => file.kind === kind));
    if (missing.length) throw new VendorError("document", missing);
    await tx.update(applications).set({
      profile, locale, status: "submitted", submission, submittedAt: new Date(), updatedAt: new Date()
    }).where(eq(applications.id, application.id));
    await tx.insert(applicationEvents).values({
      applicationId: application.id, kind: "submitted", submission,
      snapshot: { profile, documentIds: files.map(file => file.id) }
    });
    return application.id;
  });
}

export async function applicantDocument(session: Applicant, id: string) {
  assertApplicant(session);
  const [file] = await getDatabase().select({
    name: documents.name, mime: documents.mime, content: documents.content
  }).from(documents).innerJoin(applications, eq(documents.applicationId, applications.id))
    .where(and(eq(documents.id, id), eq(applications.accountId, session.accountId)));
  if (!file) throw new VendorError("missing");
  return file;
}

const authorizedShop = alias(shops, "authorized_shop");
async function memberShop(db: Reader, session: Applicant, shopId?: string, lock = false, includeSuspended = false) {
  assertApplicant(session);
  const query = db.select({
    id: authorizedShop.id, name: authorizedShop.name, description: authorizedShop.description, policies: authorizedShop.policies,
    pickupAddress: authorizedShop.pickupAddress, verified: authorizedShop.verified, official: authorizedShop.official,
    hasLogo: authorizedShop.logoMime, suspendedAt: authorizedShop.suspendedAt, suspensionReason: authorizedShop.suspensionReason
  }).from(authorizedShop)
    .innerJoin(shopMemberships, eq(shopMemberships.shopId, authorizedShop.id))
    .innerJoin(applications, eq(applications.id, authorizedShop.applicationId))
    .where(and(eq(shopMemberships.accountId, session.accountId), eq(applications.accountId, session.accountId),
      eq(applications.status, "accepted"), includeSuspended ? undefined : isNull(authorizedShop.suspendedAt),
      shopId ? eq(authorizedShop.id, shopId) : undefined));
  const [shop] = lock ? await query.for("update", { of: authorizedShop }) : await query;
  return shop ?? null;
}

// Downstream vendor endpoints must use this guard with the requested shop ID.
export async function requireShop(session: Applicant, shopId: string, db: Reader = getDatabase()) {
  const shop = await memberShop(db, session, shopId, db !== getDatabase());
  if (!shop) throw new VendorError("forbidden");
  return shop;
}

export async function ownShop(session: Applicant) {
  return memberShop(getDatabase(), session, undefined, false, true);
}

export async function updateShop(session: Applicant, shopId: string, profile: z.infer<typeof shopSchema>) {
  return getDatabase().transaction(async tx => {
    await requireShop(session, shopId, tx);
    await tx.update(shops).set(profile).where(eq(shops.id, shopId));
  });
}

export async function updateLogo(session: Applicant, shopId: string, file: Upload | null) {
  return getDatabase().transaction(async tx => {
    await requireShop(session, shopId, tx);
    await tx.update(shops).set({ logo: file?.content ?? null, logoMime: file?.mime ?? null }).where(eq(shops.id, shopId));
  });
}

export async function shopLogo(session: Applicant, shopId: string) {
  await requireShop(session, shopId);
  const [shop] = await getDatabase().select({ content: shops.logo, mime: shops.logoMime }).from(shops).where(eq(shops.id, shopId));
  if (!shop?.content || !shop.mime) throw new VendorError("missing");
  return { name: "shop-logo", content: shop.content, mime: shop.mime };
}

export function applicationSummary(application: Application) {
  return { status: application.status, submission: application.submission };
}

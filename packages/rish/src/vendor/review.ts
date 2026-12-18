import { and, asc, desc, eq, gt, ilike, lte, or, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { applications, applicationEvents, documents, shops, shopMemberships } from "@rish/db/vendor-schema";
import { requireStaff } from "../backoffice/session";
import { allows, StaffError } from "../backoffice/contracts";
import { recordStaffAudit } from "../backoffice/audit";
import { deliverEmailNotice, emailDeliveryMode } from "../auth/email-delivery";
import { applicationSummary, latestDocuments } from "./service";
import type { ApplicationStatus, Review } from "./contracts";

export async function reviewQueue(token: string | undefined, options: {
  query: string; status?: ApplicationStatus; order: "oldest" | "newest"; page: number;
}) {
  await requireStaff(token, "vendor.application.read");
  const pattern = "%" + options.query.replace(/[\\%_]/g, "\\$&") + "%";
  const businessName = sql<string>`${applicationEvents.snapshot}->'profile'->>'businessName'`;
  const rows = await getDatabase().select({
    id: applications.id, email: applications.email, businessName, status: applications.status,
    submission: applications.submission, submittedAt: applications.submittedAt, shopId: shops.id, shopName: shops.name
  }).from(applications)
    .innerJoin(applicationEvents, and(eq(applicationEvents.applicationId, applications.id),
      eq(applicationEvents.kind, "submitted"), eq(applicationEvents.submission, applications.submission)))
    .leftJoin(shops, eq(shops.applicationId, applications.id))
    .where(and(gt(applications.submission, 0), options.status ? eq(applications.status, options.status) : undefined,
      options.query ? or(ilike(businessName, pattern), ilike(applications.email, pattern),
        ilike(sql`${applications.id}::text`, pattern), ilike(shops.name, pattern), ilike(sql`${shops.id}::text`, pattern)) : undefined))
    .orderBy(options.order === "oldest" ? asc(applications.submittedAt) : desc(applications.submittedAt), asc(applications.id))
    .limit(31).offset((options.page - 1) * 30);
  return { rows: rows.slice(0, 30), hasMore: rows.length > 30 };
}

export async function reviewApplication(token: string | undefined, id: string) {
  const actor = await requireStaff(token, "vendor.application.read");
  const db = getDatabase();
  const [application] = await db.select({
    id: applications.id, status: applications.status, submission: applications.submission,
    accountId: applications.accountId, email: applications.email, submittedAt: applications.submittedAt
  }).from(applications).where(and(eq(applications.id, id), gt(applications.submission, 0)));
  if (!application) throw new StaffError("missing");
  const history = await db.select().from(applicationEvents).where(eq(applicationEvents.applicationId, id))
    .orderBy(asc(applicationEvents.occurredAt), asc(applicationEvents.id));
  const submitted = history.find(event => event.kind === "submitted" && event.submission === application.submission);
  if (!submitted?.snapshot) throw new StaffError("missing");
  const mayOpen = allows(actor, "vendor.document.read");
  const files = mayOpen ? await latestDocuments(db, id, application.submission) : [];
  const historyFiles = mayOpen ? await db.select({
    id: documents.id, kind: documents.kind, name: documents.name, size: documents.size, revision: documents.revision
  }).from(documents).where(and(eq(documents.applicationId, id), lte(documents.revision, application.submission))) : [];
  const [shop] = await db.select({
    id: shops.id, name: shops.name, verified: shops.verified, official: shops.official,
    accountId: shopMemberships.accountId
  }).from(shops).innerJoin(shopMemberships, eq(shopMemberships.shopId, shops.id)).where(eq(shops.applicationId, id));
  // Document IDs in previous submission snapshots are also restricted.
  return { application, profile: submitted.snapshot.profile, files, historyFiles, shop: shop ?? null,
    history: history.map(event => ({ ...event, snapshot: event.snapshot && {
      profile: event.snapshot.profile, documentIds: mayOpen ? event.snapshot.documentIds : []
    } })),
    mayOpen, mayDecide: allows(actor, "vendor.application.decide") };
}

export async function reviewerDocument(token: string | undefined, id: string) {
  const actor = await requireStaff(token, "vendor.application.read");
  if (!allows(actor, "vendor.document.read")) throw new StaffError("forbidden");
  const [file] = await getDatabase().select({
    name: documents.name, mime: documents.mime, content: documents.content
  }).from(documents).innerJoin(applications, eq(documents.applicationId, applications.id))
    .where(and(eq(documents.id, id), lte(documents.revision, applications.submission)));
  if (!file) throw new StaffError("missing");
  return file;
}

export async function decideApplication(token: string | undefined, id: string, review: Review) {
  const result = await getDatabase().transaction(async tx => {
    const actor = await requireStaff(token, "vendor.application.decide", tx);
    if (!allows(actor, "vendor.application.read")) throw new StaffError("forbidden");
    const [application] = await tx.select().from(applications).where(and(eq(applications.id, id), gt(applications.submission, 0))).for("update");
    if (!application) throw new StaffError("missing");
    if (application.submission !== review.submission) throw new StaffError("conflict");
    const before = applicationSummary(application);
    if (review.action !== "note") {
      if (application.status !== "submitted") throw new StaffError("conflict");
      await tx.update(applications).set({ status: review.action, updatedAt: new Date() }).where(eq(applications.id, id));
      if (review.action === "accepted") {
        const [shop] = await tx.insert(shops).values({
          applicationId: id, name: application.profile.businessName, pickupAddress: application.profile.address,
          official: application.profile.vendorType === "official"
        }).returning({ id: shops.id });
        await tx.insert(shopMemberships).values({ shopId: shop.id, accountId: application.accountId });
      }
    }
    await tx.insert(applicationEvents).values({
      applicationId: id, kind: review.action, submission: review.submission, actorId: actor.accountId,
      actorLabel: actor.email, reason: review.reason
    });
    await recordStaffAudit(tx, actor, {
      action: "vendor." + review.action, targetType: "vendor.application", targetId: id,
      targetLabel: application.email, before,
      after: { ...before, status: review.action === "note" ? application.status : review.action }
    });
    return { email: application.email, locale: application.locale };
  });
  if (review.action !== "corrections") return { notified: null };
  const mode = emailDeliveryMode();
  const bn = result.locale === "bn";
  const origin = process.env.RISH_BACKOFFICE_ORIGIN || process.env.RISH_AUTH_ORIGIN || "https://rish.bd";
  const notified = mode && await deliverEmailNotice(mode, result.email, {
    subject: bn ? "রিশ ভেন্ডর আবেদনে সংশোধন প্রয়োজন" : "Changes needed in your Rish vendor application",
    text: (bn ? "সংশোধনের অনুরোধ দেখতে আপনার ভেন্ডর অ্যাকাউন্টে সাইন ইন করুন।" :
      "Sign in to your vendor account to view the requested changes.") + "\n" + origin + "/vendor/become-a-vendor"
  });
  return { notified: Boolean(notified) };
}

import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { categories, brands, products, variants, offers, inventory, listingEvents, specReports, offerPhotos } from "@rish/db/catalog-schema";
import { shops } from "@rish/db/vendor-schema";
import type { IdentityTransaction } from "../auth/identity-store";
import { requireShop, type Applicant, type Upload } from "../vendor/service";
import { VendorError } from "../vendor/contracts";
import { StaffError } from "../backoffice/contracts";
import { requireStaff } from "../backoffice/session";
import { recordStaffAudit } from "../backoffice/audit";
import { invalidSpecs, moderationAllowed, type OfferWrite, type StaffWrite, reportSchema } from "./contracts";
import type { z } from "zod";
import { publicOfferCondition as visible } from "./visibility";

type Reader = ReturnType<typeof getDatabase> | IdentityTransaction;

// Serialize catalog definition changes with listing writes and moderation. Shop
// access is also locked by requireShop so suspension cannot race profile edits.
async function lockCatalog(tx: IdentityTransaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(921704)`);
}

function listingQuery(db: Reader) {
  return db.select({
    offer: offers, quantity: inventory.quantity, variant: variants, product: products, category: categories,
    brand: brands.name, shop: { id: shops.id, name: shops.name, verified: shops.verified, official: shops.official, policies: shops.policies, description: shops.description,
      suspendedAt: shops.suspendedAt }
  }).from(offers).innerJoin(inventory, eq(inventory.offerId, offers.id))
    .innerJoin(variants, eq(variants.id, offers.variantId))
    .innerJoin(products, eq(products.id, variants.productId))
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(brands, eq(brands.id, products.brandId))
    .innerJoin(shops, eq(shops.id, offers.shopId));
}

const photoMetadata = { id: offerPhotos.id, offerId: offerPhotos.offerId, name: offerPhotos.name, mime: offerPhotos.mime };
async function photosFor(db: Reader, offerIds: string[]) {
  return offerIds.length ? db.select(photoMetadata).from(offerPhotos).where(inArray(offerPhotos.offerId, offerIds))
    .orderBy(asc(offerPhotos.createdAt), asc(offerPhotos.id)) : [];
}

export async function publicCatalog(productId?: string) {
  const { rows, photos } = await getDatabase().transaction(async tx => {
    const rows = await listingQuery(tx).where(and(visible, productId ? eq(products.id, productId) : undefined))
      .orderBy(asc(products.name), asc(offers.pricePoisha), asc(offers.id));
    return { rows, photos: await photosFor(tx, rows.map(row => row.offer.id)) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  const photosByOffer = new Map<string, { id: string; url: string }[]>();
  for (const photo of photos) {
    const entry = { id: photo.id, url: "/api/catalog/photos/" + photo.id };
    const group = photosByOffer.get(photo.offerId);
    if (group) group.push(entry); else photosByOffer.set(photo.offerId, [entry]);
  }
  // Brand values stay separate from each shop's values. The detail client can
  // prefer a verified key and still show its provenance and vendor alternatives.
  return rows.map(({ offer, quantity, variant, product, category, brand, shop }) => ({
    product, category, brand, variant: { id: variant.id, name: variant.name, brandSpecs: variant.brandSpecs, verificationSource: variant.verificationSource },
    offer: { id: offer.id, sku: offer.sku, pricePoisha: offer.pricePoisha, quantity, available: quantity > 0,
      photos: photosByOffer.get(offer.id) ?? [], vendorSpecs: offer.vendorSpecs },
    shop: { id: shop.id, name: shop.name, verified: shop.verified, official: shop.official, policies: shop.policies, description: shop.description }
  }));
}

export async function catalogDefinitions(db: Reader = getDatabase()) {
  const [categoryList, brandList] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.slug)), db.select().from(brands).orderBy(asc(brands.name))
  ]);
  return { categories: categoryList, brands: brandList };
}

export async function vendorCatalog(session: Applicant, shopId: string) {
  const db = getDatabase();
  const shop = await requireShop(session, shopId, db);
  const [definitions, own, available] = await Promise.all([
    catalogDefinitions(db),
    listingQuery(db).where(eq(offers.shopId, shopId)).orderBy(desc(offers.updatedAt)),
    publicCatalog()
  ]);
  const catalog = Array.from(new Map(available.map(row => [row.variant.id, {
    product: row.product, variant: row.variant, category: row.category, brand: row.brand
  }])).values());
  const history = await db.select({
    offerId: listingEvents.offerId, status: listingEvents.status, reason: listingEvents.reason, occurredAt: listingEvents.occurredAt
  }).from(listingEvents).innerJoin(offers, eq(offers.id, listingEvents.offerId))
    .where(eq(offers.shopId, shopId)).orderBy(desc(listingEvents.occurredAt));
  return { shop, ...definitions, own, catalog, history, photos: await photosFor(db, own.map(row => row.offer.id)) };
}

export async function writeOffer(session: Applicant, shopId: string, input: OfferWrite) {
  return getDatabase().transaction(async tx => {
    await lockCatalog(tx);
    await requireShop(session, shopId, tx);
    const { sku, pricePoisha, quantity, vendorSpecs } = input;
    let variantId: string;
    let category: typeof categories.$inferSelect | undefined;
    let prior: typeof offers.$inferSelect | undefined;
    if (input.action === "create") {
      [category] = await tx.select().from(categories).where(eq(categories.id, input.categoryId));
      if (input.brandId && !(await tx.select({ id: brands.id }).from(brands).where(eq(brands.id, input.brandId))).length)
        throw new VendorError("invalid", ["brandId"]);
      if (!category) throw new VendorError("invalid", ["categoryId"]);
      const [product] = await tx.insert(products).values({ categoryId: category.id, brandId: input.brandId, name: input.productName }).returning();
      const [variant] = await tx.insert(variants).values({ productId: product.id, name: input.variantName }).returning();
      variantId = variant.id;
    } else if (input.action === "variant") {
      const [published] = await listingQuery(tx).where(and(eq(products.id, input.productId), visible)).limit(1);
      if (!published) throw new VendorError("missing");
      category = published.category;
      const [variant] = await tx.insert(variants).values({ productId: input.productId, name: input.variantName }).onConflictDoNothing().returning();
      if (!variant) throw new VendorError("conflict", ["variantName"]);
      variantId = variant.id;
    } else {
      if (input.action === "edit") {
        [prior] = await tx.select().from(offers).where(and(eq(offers.id, input.offerId), eq(offers.shopId, shopId))).for("update");
        if (!prior) throw new VendorError("missing");
        if (prior.revision !== input.revision) throw new VendorError("conflict");
        variantId = prior.variantId;
      } else {
        variantId = input.variantId;
        const [published] = await listingQuery(tx).where(and(eq(variants.id, variantId), visible)).limit(1);
        if (!published) throw new VendorError("missing");
      }
      const [selected] = await tx.select({ category: categories }).from(variants)
        .innerJoin(products, eq(products.id, variants.productId)).innerJoin(categories, eq(categories.id, products.categoryId))
        .where(eq(variants.id, variantId));
      category = selected?.category;
    }
    if (!category) throw new VendorError("missing");
    const invalid = invalidSpecs(category.template, vendorSpecs);
    if (invalid.length) throw new VendorError("invalid", invalid);
    const [duplicate] = await tx.select({ id: offers.id }).from(offers).where(and(eq(offers.shopId, shopId), eq(offers.sku, sku)));
    if (duplicate && duplicate.id !== prior?.id) throw new VendorError("conflict", ["sku"]);
    const contentChanged = !prior || prior.sku !== sku ||
      Object.keys(prior.vendorSpecs).length !== Object.keys(vendorSpecs).length ||
      Object.entries(vendorSpecs).some(([key, value]) => prior?.vendorSpecs[key] !== value);
    const resubmit = !prior || contentChanged || prior.status === "declined" || prior.status === "unpublished";
    const values = { sku, pricePoisha, vendorSpecs };
    const [offer] = prior
      ? await tx.update(offers).set({ ...values, revision: prior.revision + 1, updatedAt: new Date(),
        ...(resubmit ? { status: "pending" as const, reason: null } : {}) }).where(eq(offers.id, prior.id)).returning()
      : await tx.insert(offers).values({ ...values, shopId, variantId }).onConflictDoNothing().returning();
    if (!offer) throw new VendorError("conflict");
    await tx.insert(inventory).values({ offerId: offer.id, quantity }).onConflictDoUpdate({ target: inventory.offerId, set: { quantity } });
    if (resubmit) await tx.insert(listingEvents).values({ offerId: offer.id, status: "pending", revision: offer.revision });
    return offer;
  });
}

export async function staffCatalog() {
  const db = getDatabase();
  const [definitions, listings, history, reports, shopList] = await Promise.all([
    catalogDefinitions(db),
    listingQuery(db).orderBy(desc(offers.updatedAt)),
    db.select().from(listingEvents).orderBy(desc(listingEvents.occurredAt)),
    db.select({ id: specReports.id, offerId: specReports.offerId, field: specReports.field, source: specReports.source,
      reportedValue: specReports.reportedValue, reason: specReports.reason, status: specReports.status, decisionReason: specReports.decisionReason,
      createdAt: specReports.createdAt, decidedAt: specReports.decidedAt, actorId: specReports.actorId }).from(specReports).orderBy(desc(specReports.createdAt)),
    db.select({ id: shops.id, name: shops.name, suspendedAt: shops.suspendedAt, suspensionReason: shops.suspensionReason }).from(shops).orderBy(asc(shops.name))
  ]);
  return { ...definitions, listings, history, reports, shops: shopList, photos: await photosFor(db, listings.map(row => row.offer.id)) };
}

export async function writeCatalog(token: string | undefined, input: StaffWrite) {
  return getDatabase().transaction(async tx => {
    const actor = await requireStaff(token, "catalog.moderate", tx);
    await requireStaff(token, "catalog.read", tx);
    await lockCatalog(tx);
    switch (input.action) {
      case "category": {
        const { id, parentId, name, slug, template, revision } = input;
        const definitions = await tx.select().from(categories);
        const previous = definitions.find(row => row.id === id);
        if (id && !previous) throw new StaffError("missing");
        if (previous && previous.revision !== revision) throw new StaffError("conflict");
        const byId = new Map(definitions.map(row => [row.id, row]));
        let parent = parentId;
        while (parent) {
          if (parent === id || !byId.has(parent)) throw new StaffError("invalid");
          parent = byId.get(parent)!.parentId;
        }
        if (definitions.some(row => row.slug === slug && row.id !== id)) throw new StaffError("conflict");
        // Edits can enrich templates, but cannot invalidate stored values or
        // silently introduce required fields on existing offers.
        if (previous) {
          const rows = await listingQuery(tx).where(eq(categories.id, previous.id));
          if (rows.some(row => invalidSpecs(template, row.offer.vendorSpecs).length ||
             invalidSpecs(template, row.variant.brandSpecs, false).length)) throw new StaffError("conflict");
        }
        const values = { parentId, name, slug, template, revision: (previous?.revision ?? 0) + 1 };
        const [category] = previous
          ? await tx.update(categories).set(values).where(eq(categories.id, previous.id)).returning()
          : await tx.insert(categories).values(values).returning();
        await recordStaffAudit(tx, actor, { action: "catalog.category", targetType: "category", targetId: category.id,
          targetLabel: name.en, before: previous, after: category });
        return category;
      }
      case "brand": {
        const { id, name, slug } = input;
        const [previous] = id ? await tx.select().from(brands).where(eq(brands.id, id)) : [];
        if (id && !previous) throw new StaffError("missing");
        const [duplicate] = await tx.select().from(brands).where(eq(brands.slug, slug));
        if (duplicate && duplicate.id !== id) throw new StaffError("conflict");
        const [brand] = previous ? await tx.update(brands).set({ name, slug }).where(eq(brands.id, previous.id)).returning()
          : await tx.insert(brands).values({ name, slug }).returning();
        await recordStaffAudit(tx, actor, { action: "catalog.brand", targetType: "brand", targetId: brand.id, targetLabel: name, before: previous, after: brand });
        return brand;
      }
      case "verify": {
        const [row] = await listingQuery(tx).where(eq(variants.id, input.variantId)).limit(1);
        if (!row) throw new StaffError("missing");
        if (!row.product.brandId || invalidSpecs(row.category.template, input.values, false).length) throw new StaffError("invalid");
        const [variant] = await tx.update(variants).set({ brandSpecs: input.values, verificationSource: input.source })
          .where(eq(variants.id, input.variantId)).returning();
        await recordStaffAudit(tx, actor, { action: "catalog.verify", targetType: "variant", targetId: variant.id,
          before: { values: row.variant.brandSpecs, source: row.variant.verificationSource },
          after: { values: variant.brandSpecs, source: variant.verificationSource } });
        return variant;
      }
      case "moderate": {
        const [row] = await listingQuery(tx).where(eq(offers.id, input.offerId));
        if (!row) throw new StaffError("missing");
        const before = row.offer;
        if (before.revision !== input.revision || !moderationAllowed(before.status, input.status)) throw new StaffError("conflict");
        if (input.status === "approved" && (row.shop.suspendedAt || invalidSpecs(row.category.template, before.vendorSpecs).length)) throw new StaffError("conflict");
        const [offer] = await tx.update(offers).set({ status: input.status, reason: input.reason,
          revision: before.revision + 1, updatedAt: new Date() }).where(eq(offers.id, before.id)).returning();
        await tx.insert(listingEvents).values({ offerId: offer.id, actorId: actor.accountId, actorLabel: actor.email,
          status: offer.status, reason: offer.reason, revision: offer.revision });
        await recordStaffAudit(tx, actor, { action: "catalog.moderate", targetType: "offer", targetId: offer.id, targetLabel: row.product.name,
          before: { status: before.status, reason: before.reason, revision: before.revision },
          after: { status: offer.status, reason: offer.reason, revision: offer.revision } });
        return offer;
      }
      case "report": {
        const [report] = await tx.select().from(specReports).where(eq(specReports.id, input.reportId));
        if (!report) throw new StaffError("missing");
        if (report.status !== "open") throw new StaffError("conflict");
        const [updated] = await tx.update(specReports).set({ status: input.status, decisionReason: input.reason,
          actorId: actor.accountId, decidedAt: new Date() }).where(eq(specReports.id, report.id)).returning();
        await recordStaffAudit(tx, actor, { action: "catalog.report", targetType: "spec_report", targetId: report.id,
          before: { status: report.status }, after: { status: updated.status, reason: updated.decisionReason } });
        return updated;
      }
      case "suspend": {
        const [shop] = await tx.select({ id: shops.id, name: shops.name, suspendedAt: shops.suspendedAt, reason: shops.suspensionReason })
          .from(shops).where(eq(shops.id, input.shopId)).for("update");
        if (!shop) throw new StaffError("missing");
        if (Boolean(shop.suspendedAt) === input.suspended) throw new StaffError("conflict");
        await tx.update(shops).set({ suspendedAt: input.suspended ? new Date() : null, suspensionReason: input.suspended ? input.reason : null })
          .where(eq(shops.id, shop.id));
        const affected = await tx.select({ id: offers.id }).from(offers).where(and(eq(offers.shopId, shop.id), eq(offers.status, "approved")));
        await recordStaffAudit(tx, actor, { action: input.suspended ? "catalog.suspend" : "catalog.reinstate", targetType: "shop", targetId: shop.id,
          targetLabel: shop.name, before: { suspended: Boolean(shop.suspendedAt), reason: shop.reason },
          after: { suspended: input.suspended, reason: input.reason, affectedOffers: affected.map(row => row.id) } });
        return { id: shop.id, suspended: input.suspended };
      }
    }
  });
}

export async function reportSpecification(input: z.infer<typeof reportSchema>, reporterId: string) {
  return getDatabase().transaction(async tx => {
    await lockCatalog(tx);
    const [row] = await listingQuery(tx).where(and(eq(offers.id, input.offerId), visible));
    if (!row) throw new VendorError("missing");
    const values = input.source === "brand" ? row.variant.brandSpecs : row.offer.vendorSpecs;
    if (input.source === "listing" ? input.field !== "listing" : !Object.hasOwn(values, input.field)) throw new VendorError("invalid");
    const recent = await tx.select({ id: specReports.id }).from(specReports).where(and(eq(specReports.reporterId, reporterId),
      gt(specReports.createdAt, new Date(Date.now() - 60 * 60 * 1000)))).limit(10);
    if (recent.length >= 10) throw new VendorError("conflict");
    const [report] = await tx.insert(specReports).values({ ...input, reporterId, reportedValue: input.source === "listing" ? null : values[input.field] })
      .onConflictDoNothing().returning({ id: specReports.id });
    if (!report) throw new VendorError("conflict");
    return report;
  });
}

export async function changeOfferPhoto(session: Applicant, shopId: string, offerId: string, change: { file: Upload } | { photoId: string }) {
  return getDatabase().transaction(async tx => {
    await lockCatalog(tx);
    await requireShop(session, shopId, tx);
    const [offer] = await tx.select().from(offers).where(and(eq(offers.id, offerId), eq(offers.shopId, shopId))).for("update");
    if (!offer) throw new VendorError("missing");
    if ("file" in change) {
      const existing = await photosFor(tx, [offerId]);
      if (existing.length >= 8) throw new VendorError("conflict");
      await tx.insert(offerPhotos).values({ offerId, ...change.file });
    } else {
      const [removed] = await tx.delete(offerPhotos).where(and(eq(offerPhotos.id, change.photoId), eq(offerPhotos.offerId, offerId))).returning({ id: offerPhotos.id });
      if (!removed) throw new VendorError("missing");
    }
    const revision = offer.revision + 1;
    await tx.update(offers).set({ status: "pending", reason: null, revision, updatedAt: new Date() }).where(eq(offers.id, offerId));
    await tx.insert(listingEvents).values({ offerId, status: "pending", revision });
  });
}

function photoQuery(db: Reader) {
  return db.select({ name: offerPhotos.name, mime: offerPhotos.mime, content: offerPhotos.content })
    .from(offerPhotos).innerJoin(offers, eq(offerPhotos.offerId, offers.id)).innerJoin(shops, eq(offers.shopId, shops.id));
}
export async function publicOfferPhoto(id: string) {
  const [photo] = await photoQuery(getDatabase()).where(and(eq(offerPhotos.id, id), visible));
  if (!photo) throw new VendorError("missing");
  return photo;
}
export async function vendorOfferPhoto(session: Applicant, shopId: string, id: string) {
  await requireShop(session, shopId);
  const [photo] = await photoQuery(getDatabase()).where(and(eq(offerPhotos.id, id), eq(offers.shopId, shopId)));
  if (!photo) throw new VendorError("missing");
  return photo;
}
export async function staffOfferPhoto(id: string) {
  const [photo] = await photoQuery(getDatabase()).where(eq(offerPhotos.id, id));
  if (!photo) throw new StaffError("missing");
  return photo;
}

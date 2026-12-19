import { desc, eq, inArray, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { marketplaceSettings, staffAudit, type AuditSnapshot } from "@rish/db/backoffice-schema";
import { categories, products } from "@rish/db/catalog-schema";
import { shops } from "@rish/db/vendor-schema";
import { campaigns, campaignProducts } from "@rish/db/storefront-schema";
import { StaffError } from "../backoffice/contracts";
import { requireStaff } from "../backoffice/session";
import { recordStaffAudit } from "../backoffice/audit";
import type { IdentityTransaction } from "../auth/identity-store";
import { currentMarketplacePolicy } from "./current";
import { marketplacePolicySchema, type SettingsChange, type CampaignChange } from "./contracts";

function auditValue(value: unknown): AuditSnapshot {
  return JSON.parse(JSON.stringify(value)) as AuditSnapshot;
}

export async function settingsWorkspace(token: string | undefined) {
  await requireStaff(token, "settings.read");
  return getDatabase().transaction(async tx => {
    const [current, history, shopOptions, categoryOptions] = await Promise.all([
      currentMarketplacePolicy(tx),
      tx.select({ id: marketplaceSettings.id, effectiveAt: marketplaceSettings.effectiveAt, reason: marketplaceSettings.reason,
        actor: staffAudit.actorLabel, before: staffAudit.before, after: staffAudit.after }).from(marketplaceSettings)
        .leftJoin(staffAudit, sql`${staffAudit.targetId} = ${marketplaceSettings.id}::text and ${staffAudit.action} = 'settings.update'`)
        .orderBy(desc(marketplaceSettings.effectiveAt)).limit(100),
      tx.select({ id: shops.id, name: shops.name }).from(shops).orderBy(shops.name),
      tx.select({ id: categories.id, name: categories.name }).from(categories).orderBy(categories.slug)
    ]);
    return { current, history, shops: shopOptions, categories: categoryOptions };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function updateMarketplaceSettings(token: string | undefined, change: SettingsChange) {
  return getDatabase().transaction(async tx => {
    // Serialize with orders, catalog, payment and finance changes.
    await tx.execute(sql`select pg_advisory_xact_lock(921704)`);
    const actor = await requireStaff(token, "settings.manage", tx);
    const current = await currentMarketplacePolicy(tx);
    if (change.version !== current.id) throw new StaffError("conflict");
    const next = marketplacePolicySchema.safeParse({ ...current.value,
      pricing: { ...current.value.pricing, ...change.pricing }, finance: { ...current.value.finance, ...change.finance },
      ranking: change.ranking ?? current.value.ranking, returnWindowDays: change.returnWindowDays ?? current.value.returnWindowDays });
    if (!next.success || next.data.pricing.enabledPayments.filter(m => m !== "cod").join() !== current.value.pricing.enabledPayments.filter(m => m !== "cod").join()) throw new StaffError("invalid");
    const shopIds = [...new Set([...Object.keys(next.data.pricing.shopCoverage), ...Object.keys(next.data.finance.shopCommissionBps)])];
    const categoryIds = Object.keys(next.data.finance.categoryCommissionBps);
    if (shopIds.length && (await tx.select({ id: shops.id }).from(shops).where(inArray(shops.id, shopIds))).length !== shopIds.length ||
        categoryIds.length && (await tx.select({ id: categories.id }).from(categories).where(inArray(categories.id, categoryIds))).length !== categoryIds.length) {
      throw new StaffError("invalid");
    }
    const [version] = await tx.insert(marketplaceSettings).values({ value: next.data, actorId: actor.accountId, reason: change.reason,
      effectiveAt: sql`clock_timestamp()` }).returning({ id: marketplaceSettings.id, effectiveAt: marketplaceSettings.effectiveAt });
    await recordStaffAudit(tx, actor, { action: "settings.update", targetType: "marketplace.settings", targetId: version.id,
      before: auditValue(current.value), after: auditValue({ ...next.data, effectiveAt: version.effectiveAt, reason: change.reason }) });
    return version;
  });
}

async function campaignRows(tx: IdentityTransaction) {
  const rows = await tx.select().from(campaigns).orderBy(desc(campaigns.startsAt), campaigns.id);
  const links = await tx.select().from(campaignProducts).orderBy(campaignProducts.position, campaignProducts.productId);
  return rows.map(row => ({ ...row, productIds: links.filter(link => link.campaignId === row.id).map(link => link.productId) }));
}
export async function campaignWorkspace(token: string | undefined) {
  await requireStaff(token, "settings.read");
  return getDatabase().transaction(async tx => {
    const [rows, productOptions, history] = await Promise.all([
      campaignRows(tx), tx.select({ id: products.id, name: products.name }).from(products).orderBy(products.name),
      tx.select({ id: staffAudit.id, targetId: staffAudit.targetId, actor: staffAudit.actorLabel, occurredAt: staffAudit.occurredAt,
        before: staffAudit.before, after: staffAudit.after }).from(staffAudit).where(eq(staffAudit.targetType, "storefront.campaign"))
        .orderBy(desc(staffAudit.occurredAt)).limit(100)
    ]);
    return { rows, products: productOptions, history };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function saveCampaign(token: string | undefined, change: CampaignChange) {
  return getDatabase().transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(921704)`);
    const actor = await requireStaff(token, "settings.manage", tx);
    const { id, revision, productIds, reason, startsAt, endsAt, ...content } = change;
    const values = { ...content, startsAt: new Date(startsAt), endsAt: new Date(endsAt) };
    if (productIds.length && (await tx.select({ id: products.id }).from(products).where(inArray(products.id, productIds))).length !== productIds.length) throw new StaffError("invalid");
    let before: Awaited<ReturnType<typeof campaignRows>>[number] | undefined;
    if (id) {
      before = (await campaignRows(tx)).find(c => c.id === id);
      if (!before) throw new StaffError("missing");
      if (before.revision !== revision) throw new StaffError("conflict");
    }
    const [row] = id ? await tx.update(campaigns).set({ ...values, revision: sql`${campaigns.revision} + 1` }).where(eq(campaigns.id, id)).returning() :
      await tx.insert(campaigns).values(values).returning();
    await tx.delete(campaignProducts).where(eq(campaignProducts.campaignId, row.id));
    if (productIds.length) await tx.insert(campaignProducts).values(productIds.map((productId, position) => ({ campaignId: row.id, productId, position })));
    await recordStaffAudit(tx, actor, { action: "campaign.save", targetType: "storefront.campaign", targetId: row.id,
      targetLabel: row.title.en, before: before ? auditValue(before) : undefined, after: auditValue({ ...row, productIds, reason }) });
    return { id: row.id, revision: row.revision };
  });
}

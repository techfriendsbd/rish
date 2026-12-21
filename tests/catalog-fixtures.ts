import { randomUUID } from "node:crypto";
import { connectDatabase } from "../packages/db/src/client.ts";
import { opaqueToken, tokenHash } from "../packages/rish/src/auth/tokens.ts";
import { signStaffToken } from "../packages/rish/src/backoffice/jwt.ts";

export type CatalogFixture = {
  tag: string;
  vendors: { accountId: string; shopId: string; token: string }[];
  staff: { accountId: string; token: string }[];
};

// Isolated fixture accounts start with upstream session and shop grants already
// issued. Module 02 and 03 tests separately exercise the real proof flows.
export async function createCatalogFixture(): Promise<CatalogFixture> {
  const db = connectDatabase();
  const tag = "catalog-test-" + randomUUID().slice(0, 8);
  try {
    return await db.begin(async tx => {
      const vendors: CatalogFixture["vendors"] = [];
      const staff: CatalogFixture["staff"] = [];
      for (const index of [1, 2, 3]) {
        const email = tag + "-vendor-" + index + "@example.invalid";
        const accountId = randomUUID(), identityId = randomUUID(), applicationId = randomUUID(), shopId = randomUUID();
        const token = opaqueToken();
        const business = "Rish synthetic shop " + index + " " + tag;
        await tx`insert into rish_auth.accounts (id, scope) values (${accountId}, 'vendor')`;
        await tx`insert into rish_auth.identities (id, account_id, scope, provider, subject, email) values (${identityId}, ${accountId}, 'vendor', 'email', ${email}, ${email})`;
        await tx`insert into rish_auth.sessions (token_hash, identity_id, expires_at) values (${tokenHash(token)}, ${identityId}, now() + interval '1 hour')`;
        const profile = { businessName: business, vendorType: "independent", contactName: "Test", phone: "Test", address: "Test",
          payoutMethod: "bank", payoutProvider: "Test", payoutAccount: "Test" };
        await tx`insert into rish_vendor.applications (id, account_id, email, profile, status) values (${applicationId}, ${accountId}, ${email}, ${tx.json(profile)}, ${index === 3 ? "submitted" : "accepted"})`;
        if (index !== 3) {
          await tx`insert into rish_vendor.shops (id, application_id, name, pickup_address) values (${shopId}, ${applicationId}, ${business}, 'Fixture')`;
          await tx`insert into rish_vendor.shop_memberships (shop_id, account_id) values (${shopId}, ${accountId})`;
        }
        vendors.push({ accountId, shopId, token });
      }
      for (const [index, permissions] of [["moderator", ["catalog.read", "catalog.moderate"]], ["reader", ["catalog.read"]], ["denied", []]] as const) {
        const accountId = randomUUID(), sessionId = randomUUID();
        const expiresAt = new Date(Math.floor(Date.now() / 1000 + 900) * 1000);
        await tx`insert into rish_auth.accounts (id, scope) values (${accountId}, 'backoffice')`;
        await tx`insert into rish_backoffice.staff_accounts (account_id, email, status, permissions) values (${accountId}, ${tag + "-" + index + "@example.invalid"}, 'active', ${[...permissions]})`;
        await tx`insert into rish_backoffice.staff_credentials (account_id, password_hash) values (${accountId}, 'fixture-only')`;
        await tx`insert into rish_backoffice.sessions (id, account_id, expires_at) values (${sessionId}, ${accountId}, ${expiresAt})`;
        staff.push({ accountId, token: await signStaffToken(accountId, sessionId, expiresAt) });
      }
      return { tag, vendors, staff };
    });
  } finally { await db.end(); }
}

export async function cleanupCatalogFixture(fixture: CatalogFixture) {
  const db = connectDatabase();
  const shopIds = fixture.vendors.map(row => row.shopId);
  const vendorIds = fixture.vendors.map(row => row.accountId);
  const staffIds = fixture.staff.map(row => row.accountId);
  try {
    await db.begin(async tx => {
      await tx`delete from rish_catalog.spec_reports where offer_id in (select id from rish_catalog.offers where shop_id = any(${shopIds}::uuid[]))`;
      await tx`delete from rish_catalog.listing_events where offer_id in (select id from rish_catalog.offers where shop_id = any(${shopIds}::uuid[]))`;
      await tx`delete from rish_catalog.offer_photos where offer_id in (select id from rish_catalog.offers where shop_id = any(${shopIds}::uuid[]))`;
      await tx`delete from rish_catalog.inventory where offer_id in (select id from rish_catalog.offers where shop_id = any(${shopIds}::uuid[]))`;
      await tx`delete from rish_catalog.offers where shop_id = any(${shopIds}::uuid[])`;
      await tx`delete from rish_catalog.variants where product_id in (select id from rish_catalog.products where name = ${fixture.tag}) and id not in (select variant_id from rish_catalog.offers)`;
      await tx`delete from rish_catalog.products where name = ${fixture.tag} and id not in (select product_id from rish_catalog.variants)`;
      await tx`delete from rish_catalog.brands where slug = ${fixture.tag} and id not in (select brand_id from rish_catalog.products where brand_id is not null)`;
      await tx`delete from rish_catalog.categories where slug = ${fixture.tag + "-child"} and id not in (select category_id from rish_catalog.products)`;
      await tx`delete from rish_catalog.categories where slug = ${fixture.tag} and id not in (select category_id from rish_catalog.products)`;
      await tx`delete from rish_vendor.shop_memberships where shop_id = any(${shopIds}::uuid[])`;
      await tx`delete from rish_vendor.shops where id = any(${shopIds}::uuid[])`;
      await tx`delete from rish_vendor.applications where account_id = any(${vendorIds}::uuid[])`;
      await tx`delete from rish_backoffice.audit where actor_account_id = any(${staffIds}::uuid[])`;
      await tx`delete from rish_backoffice.sessions where account_id = any(${staffIds}::uuid[])`;
      await tx`delete from rish_backoffice.staff_accounts where account_id = any(${staffIds}::uuid[])`;
      await tx`delete from rish_auth.accounts where id = any(${[...staffIds, ...vendorIds]}::uuid[])`;
    });
  } finally { await db.end(); }
}

import { randomUUID } from "node:crypto";
import { connectDatabase } from "../packages/db/src/client.ts";

type Fixture = { tag: string; productId: string; shopIds: string[]; offerIds: string[] };
export const cartExamplePrices = [249_000, 119_000, 135_000];

export async function createCartFixture(): Promise<Fixture> {
  const db = connectDatabase(1);
  const tag = "cart-test-" + randomUUID().slice(0, 8);
  const productId = randomUUID(), categoryId = randomUUID(), variantId = randomUUID();
  try {
    return await db.begin(async tx => {
      await tx`insert into rish_catalog.categories (id, name, slug, template)
        values (${categoryId}, ${tx.json({ en: "Cart test", bn: "কার্ট পরীক্ষা" })}, ${tag}, ${tx.json({ fields: [], rules: [], synonyms: [] })})`;
      await tx`insert into rish_catalog.products (id, category_id, name) values (${productId}, ${categoryId}, ${tag})`;
      await tx`insert into rish_catalog.variants (id, product_id, name) values (${variantId}, ${productId}, 'Cart test variant')`;
      const shopIds: string[] = [], offerIds: string[] = [];
      for (const [index, price] of cartExamplePrices.entries()) {
        const accountId = randomUUID(), applicationId = randomUUID(), shopId = randomUUID(), offerId = randomUUID();
        const name = `Cart test shop ${index + 1} · ${tag}`;
        await tx`insert into rish_auth.accounts (id, scope) values (${accountId}, 'vendor')`;
        await tx`insert into rish_vendor.applications (id, account_id, email, profile, status)
          values (${applicationId}, ${accountId}, ${tag + '-' + index + '@example.invalid'}, ${tx.json({ businessName: name })}, 'accepted')`;
        await tx`insert into rish_vendor.shops (id, application_id, name, pickup_address) values (${shopId}, ${applicationId}, ${name}, 'Test')`;
        await tx`insert into rish_catalog.offers (id, shop_id, variant_id, sku, price_poisha, vendor_specs, status)
          values (${offerId}, ${shopId}, ${variantId}, 'fixture', ${price}, '{}', 'approved')`;
        await tx`insert into rish_catalog.inventory (offer_id, quantity) values (${offerId}, 6)`;
        shopIds.push(shopId);
        offerIds.push(offerId);
      }
      return { tag, productId, shopIds, offerIds };
    });
  } finally { await db.end(); }
}

export async function cleanupCartFixture(fixture: Fixture, guestIds: string[] = []) {
  const db = connectDatabase(1);
  const buyer = fixture.tag + "@example.invalid";
  try {
    await db.begin(async tx => {
      const vendors = await tx<{ account_id: string }[]>`select a.account_id from rish_vendor.applications a
        join rish_vendor.shops s on s.application_id = a.id where s.id = any(${fixture.shopIds}::uuid[])`;
      const buyers = await tx<{ account_id: string }[]>`select account_id from rish_auth.identities where scope = 'customer' and email = ${buyer}`;
      await tx`delete from rish_cart.carts where guest_id = any(${guestIds}::uuid[])
        or exists (select from jsonb_array_elements(lines) line where (line->>'offerId')::uuid = any(${fixture.offerIds}::uuid[]))`;
      await tx`delete from rish_catalog.inventory where offer_id = any(${fixture.offerIds}::uuid[])`;
      await tx`delete from rish_catalog.offers where id = any(${fixture.offerIds}::uuid[])`;
      await tx`delete from rish_vendor.shops where id = any(${fixture.shopIds}::uuid[])`;
      await tx`delete from rish_vendor.applications where account_id = any(${vendors.map(row => row.account_id)}::uuid[])`;
      await tx`delete from rish_catalog.variants where product_id = ${fixture.productId}`;
      await tx`delete from rish_catalog.products where id = ${fixture.productId}`;
      await tx`delete from rish_catalog.categories where slug = ${fixture.tag}`;
      await tx`delete from rish_auth.email_challenges where scope = 'customer' and email = ${buyer}`;
      await tx`delete from rish_auth.accounts where id = any(${[...vendors, ...buyers].map(row => row.account_id)}::uuid[])`;
    });
  } finally { await db.end(); }
}

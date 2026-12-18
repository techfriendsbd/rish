import { randomUUID } from "node:crypto";
import { connectDatabase } from "../packages/db/src/client.ts";

export async function createStorefrontFixture() {
  const sql = connectDatabase(1);
  const tag = "search-test-" + randomUUID().slice(0, 8);
  const slug = tag + "-phones";
  const brand = tag + "-brand";
  const origin = tag + "-origin";
  const title = `Photon Smartphone · ${tag}`;
  const offerShop = "Sample Mobile Shop";
  const productId = randomUUID();
  const campaignId = randomUUID();
  const flashId = randomUUID();
  const accounts = [randomUUID(), randomUUID(), randomUUID()];
  try {
    await sql.begin(async tx => {
      const template = tx.json({ fields: [], rules: [], synonyms: ["handsets", "মুঠোফোন"] });
      const [category] = await tx`insert into rish_catalog.categories (name, slug, template)
        values (${tx.json({ en: "Mobiles", bn: "মোবাইল" })}, ${slug}, ${template}) returning id`;
      const [child] = await tx`insert into rish_catalog.categories (name, slug, template, parent_id)
        values (${tx.json({ en: "Smartphones", bn: "স্মার্টফোন" })}, ${slug + "-smart"}, ${template}, ${category.id}) returning id`;
      const [maker] = await tx`insert into rish_catalog.brands (name, slug) values ('Photon', ${brand}) returning id`;
      const [from] = await tx`insert into rish_storefront.shipping_origins (slug, name)
        values (${origin}, ${tx.json({ en: "Dhaka", bn: "ঢাকা" })}) returning slug`;
      const shops = [];
      for (const [index, account] of accounts.entries()) {
        await tx`insert into rish_auth.accounts (id, scope) values (${account}, 'vendor')`;
        const [application] = await tx`insert into rish_vendor.applications (account_id, email, profile, status)
          values (${account}, ${tag + "-" + index + "@example.invalid"}, '{}', 'accepted') returning id`;
        const [shop] = await tx`insert into rish_vendor.shops (application_id, name, pickup_address, verified, official, suspended_at)
          values (${application.id}, ${index === 0 ? offerShop : `Sample Shop ${index + 1}`}, 'Fixture', ${index !== 1},
            ${index === 0}, ${index === 2 ? new Date() : null}) returning id`;
        await tx`insert into rish_storefront.shop_origins (shop_id, origin) values (${shop.id}, ${from.slug})`;
        shops.push(shop.id as string);
      }
      for (const index of Array.from({ length: 17 }, (_, n) => n)) {
        const id = index === 0 ? productId : randomUUID();
        const name = index === 0 ? title : `Photon Phone ${index} · ${tag}`;
        await tx`insert into rish_catalog.products (id, name, category_id, brand_id)
          values (${id}, ${name}, ${child.id}, ${maker.id})`;
        const [variant] = await tx`insert into rish_catalog.variants (product_id, name)
          values (${id}, '128 GB') returning id`;
        for (const [shopIndex, shop] of (index === 0 ? shops : shops.slice(0, 1)).entries()) {
          const price = index === 0 ? [249_000, 259_000, 1_000][shopIndex] : 100_000 + index * 10_000;
          const [offer] = await tx`insert into rish_catalog.offers
            (shop_id, variant_id, sku, price_poisha, vendor_specs, status)
            values (${shop}, ${variant.id}, ${`fixture-${index}`}, ${price}, '{}', ${index === 16 ? "pending" : "approved"}) returning id`;
          await tx`insert into rish_catalog.inventory (offer_id, quantity) values (${offer.id}, 5)`;
        }
        if (index === 0) await tx`insert into rish_storefront.product_discovery
          (product_id, views, rating_hundredths, rating_count) values (${id}, 50, 475, 8)`;
      }
      await tx`insert into rish_storefront.campaigns (id, kind, title, description, starts_at, ends_at, published, fixture)
        values
          (${campaignId}, 'hero', ${tx.json({ en: "Compare phones from local vendors", bn: "স্থানীয় ভেন্ডরের ফোন তুলনা করুন" })},
           ${tx.json({ en: "Explore the latest offers from shops on Rish.", bn: "রিশের দোকানগুলোর নতুন অফার দেখুন।" })},
           now() - interval '1 minute', now() + interval '1 hour', true, true),
          (${flashId}, 'flash', ${tx.json({ en: "Phone offers", bn: "ফোনের অফার" })},
           ${tx.json({ en: "Compare offers on selected phones.", bn: "নির্বাচিত ফোনের অফার তুলনা করুন।" })},
           now() - interval '1 minute', now() + interval '1 hour', true, true)`;
      await tx`insert into rish_storefront.campaign_products (campaign_id, product_id) values (${flashId}, ${productId})`;
    });
    return { tag, slug, brand, origin, title, productId, campaignId, flashId, accounts, offerShop };
  } finally { await sql.end(); }
}

type Fixture = Awaited<ReturnType<typeof createStorefrontFixture>>;

export async function shortenFlash(fixture: Fixture, seconds: number) {
  const sql = connectDatabase(1);
  try {
    await sql`update rish_storefront.campaigns set ends_at = now() + ${seconds} * interval '1 second' where id = ${fixture.flashId}`;
  } finally { await sql.end(); }
}

export async function cleanupStorefrontFixture(fixture: Fixture) {
  const sql = connectDatabase(1);
  try {
    await sql.begin(async tx => {
      const shops = await tx`select s.id from rish_vendor.shops s join rish_vendor.applications a on a.id = s.application_id
        where a.account_id = any(${fixture.accounts}::uuid[])`;
      const shopIds = shops.map(shop => shop.id as string);
      await tx`delete from rish_storefront.campaigns where id in (${fixture.campaignId}, ${fixture.flashId})`;
      await tx`delete from rish_catalog.inventory where offer_id in (select id from rish_catalog.offers where shop_id = any(${shopIds}::uuid[]))`;
      await tx`delete from rish_catalog.offers where shop_id = any(${shopIds}::uuid[])`;
      await tx`delete from rish_vendor.shops where id = any(${shopIds}::uuid[])`;
      await tx`delete from rish_storefront.shipping_origins where slug = ${fixture.origin}`;
      await tx`delete from rish_vendor.applications where account_id = any(${fixture.accounts}::uuid[])`;
      await tx`delete from rish_auth.accounts where id = any(${fixture.accounts}::uuid[])`;
      await tx`delete from rish_catalog.variants where product_id in (select p.id from rish_catalog.products p
        join rish_catalog.brands b on b.id = p.brand_id where b.slug = ${fixture.brand})`;
      await tx`delete from rish_catalog.products where brand_id = (select id from rish_catalog.brands where slug = ${fixture.brand})`;
      await tx`delete from rish_catalog.brands where slug = ${fixture.brand}`;
      await tx`delete from rish_catalog.categories where slug = ${fixture.slug + "-smart"}`;
      await tx`delete from rish_catalog.categories where slug = ${fixture.slug}`;
    });
  } finally { await sql.end(); }
}

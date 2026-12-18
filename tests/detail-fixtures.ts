import { randomUUID } from "node:crypto";
import { connectDatabase } from "../packages/db/src/client.ts";
import type { SpecTemplate } from "../packages/db/src/catalog-schema";
import { createCartFixture, cleanupCartFixture } from "./cart-fixtures";

export const detailTemplate: SpecTemplate = { fields: [
  { key: "power", label: { en: "Power", bn: "ক্ষমতা" }, group: { en: "Electrical", bn: "বৈদ্যুতিক" },
    type: "number", unit: "W", required: true, keySpec: true, synonyms: ["watt", "ওয়াট"], help: { en: "Rated input power", bn: "নির্ধারিত ইনপুট ক্ষমতা" }, options: [] },
  { key: "color", label: { en: "Colour", bn: "রং" }, group: { en: "Appearance", bn: "বাহ্যিক রূপ" },
    type: "text", unit: "", required: false, keySpec: false, synonyms: ["shade"], help: { en: "", bn: "" }, options: [] },
  { key: "warranty", label: { en: "Warranty", bn: "ওয়ারেন্টি" }, group: { en: "Service", bn: "সেবা" },
    type: "boolean", unit: "", required: false, keySpec: true, synonyms: [], help: { en: "", bn: "" }, options: [] }
], synonyms: [], rules: [
  { field: "power", context: "power", value: 40, label: { en: "Compatible power", bn: "সামঞ্জস্যপূর্ণ ক্ষমতা" } },
  { field: "power", context: "search", value: 40, label: { en: "Matches your search", bn: "অনুসন্ধানের সাথে মিল" } }
] };

export async function createDetailFixture() {
  const fixture = await createCartFixture();
  const db = connectDatabase(1);
  const soldVariantId = randomUUID();
  try {
    await db.begin(async tx => {
      await tx`update rish_catalog.categories set template = ${tx.json(detailTemplate)} where slug = ${fixture.tag}`;
      await tx`update rish_catalog.variants set name = 'Standard', brand_specs = '{"power":40}', verification_source = 'Fixture datasheet' where product_id = ${fixture.productId}`;
      await tx`insert into rish_catalog.variants (id, product_id, name) values (${soldVariantId}, ${fixture.productId}, 'Large')`;
      await tx`update rish_catalog.offers set vendor_specs = '{"power":45,"color":"Black","warranty":true}' where id = any(${fixture.offerIds}::uuid[])`;
      await tx`update rish_catalog.offers set variant_id = ${soldVariantId} where id = ${fixture.offerIds[2]}`;
      await tx`update rish_catalog.inventory set quantity = 0 where offer_id = ${fixture.offerIds[2]}`;
      await tx`update rish_vendor.shops set policies = 'Fixture returns policy' where id = any(${fixture.shopIds}::uuid[])`;
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ZkAAAAASUVORK5CYII=", "base64");
      for (const name of ["fixture-front.png", "fixture-back.png"]) {
        await tx`insert into rish_catalog.offer_photos (offer_id,name,mime,content) values (${fixture.offerIds[0]},${name},'image/png',${png})`;
      }
      await tx`insert into rish_storefront.shop_performance (shop_id,rating_hundredths,on_time_dispatch_basis_points) values (${fixture.shopIds[1]}, 480, 9800)`;
      await tx`insert into rish_storefront.product_discovery (product_id,rating_hundredths,rating_count) values (${fixture.productId},460,3)`;
    });
    return fixture;
  } catch (error) {
    await cleanupCartFixture(fixture);
    throw error;
  } finally { await db.end(); }
}

export async function cleanupDetailFixture(fixture: Awaited<ReturnType<typeof createDetailFixture>>) {
  const db = connectDatabase(1);
  try {
    await db`delete from rish_catalog.spec_reports where offer_id = any(${fixture.offerIds}::uuid[])`;
    await db`delete from rish_catalog.offer_photos where offer_id = any(${fixture.offerIds}::uuid[])`;
  } finally { await db.end(); }
  await cleanupCartFixture(fixture);
}

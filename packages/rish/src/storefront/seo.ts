import { and, eq } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { categories, inventory, offers, products, variants } from "@rish/db/catalog-schema";
import { shops } from "@rish/db/vendor-schema";
import { publicOfferCondition } from "../catalog/visibility";

export async function publicProductIndex() {
  return getDatabase().selectDistinct({ id: products.id, categoryId: products.categoryId, name: products.name })
    .from(products).innerJoin(variants, eq(variants.productId, products.id)).innerJoin(offers, eq(offers.variantId, variants.id))
    .innerJoin(shops, eq(shops.id, offers.shopId)).innerJoin(inventory, eq(inventory.offerId, offers.id)).where(publicOfferCondition);
}
export async function publicProductName(id: string) {
  const [row] = await getDatabase().select({ name: products.name }).from(products)
    .innerJoin(variants, eq(variants.productId, products.id)).innerJoin(offers, eq(offers.variantId, variants.id))
    .innerJoin(shops, eq(shops.id, offers.shopId)).innerJoin(inventory, eq(inventory.offerId, offers.id)).where(and(eq(products.id, id), publicOfferCondition)).limit(1);
  return row?.name;
}
export async function catalogCategoryIndex() {
  const [visible, rows] = await Promise.all([publicProductIndex(), getDatabase().select({ id: categories.id, parentId: categories.parentId,
    name: categories.name, slug: categories.slug }).from(categories)]);
  const ids = new Set(visible.map(row => row.categoryId));
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const id of [...ids]) {
    let parent = byId.get(id)?.parentId;
    while (parent && !ids.has(parent)) { ids.add(parent); parent = byId.get(parent)?.parentId; }
  }
  return rows.filter(row => ids.has(row.id));
}

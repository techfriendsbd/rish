import type { MetadataRoute } from "next";
import { catalogCategoryIndex, publicProductIndex } from "@rish/core/storefront/seo";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, categories] = await Promise.all([publicProductIndex(), catalogCategoryIndex()]);
  return [{ url: "https://rish.bd/" }, { url: "https://rish.bd/catalog" },
    ...categories.map(row => ({ url: "https://rish.bd/catalog?" + new URLSearchParams({ category: row.slug }) })),
    ...products.map(row => ({ url: `https://rish.bd/catalog/${row.id}` }))];
}

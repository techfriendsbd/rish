import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { brands, categories, inventory, offers, offerPhotos, products, variants } from "@rish/db/catalog-schema";
import { productDiscovery, shippingOrigins, shopOrigins } from "@rish/db/storefront-schema";
import { shops } from "@rish/db/vendor-schema";
import { publicOfferCondition } from "../catalog/visibility";
import { priceCart } from "../cart/pricing";
import type { PricingSettings } from "../cart/settings";
import { currentMarketplacePolicy } from "../marketplace/current";
import { buildMatcher } from "./match";
import { pageSize, poisha, type SearchQuery } from "./query";

async function readCatalog() {
  return getDatabase().transaction(async tx => {
    const rows = await tx.select({
      product: { id: products.id, name: products.name, createdAt: products.createdAt, categoryId: products.categoryId },
      brand: { slug: brands.slug, name: brands.name },
      variant: { id: variants.id, name: variants.name },
      offer: { id: offers.id, pricePoisha: offers.pricePoisha, quantity: inventory.quantity },
      shop: { id: shops.id, name: shops.name, verified: shops.verified, official: shops.official },
      origin: { slug: shippingOrigins.slug, name: shippingOrigins.name },
      discovery: { views: productDiscovery.views, rating: productDiscovery.ratingHundredths, count: productDiscovery.ratingCount }
    }).from(offers).innerJoin(inventory, eq(inventory.offerId, offers.id))
      .innerJoin(variants, eq(offers.variantId, variants.id))
      .innerJoin(products, eq(variants.productId, products.id))
      .innerJoin(shops, eq(offers.shopId, shops.id))
      .leftJoin(brands, eq(products.brandId, brands.id))
      .leftJoin(productDiscovery, eq(products.id, productDiscovery.productId))
      .leftJoin(shopOrigins, eq(shops.id, shopOrigins.shopId))
      .leftJoin(shippingOrigins, eq(shopOrigins.origin, shippingOrigins.slug))
      .where(publicOfferCondition);
    const tree = await tx.select({
      id: categories.id, parentId: categories.parentId, slug: categories.slug, name: categories.name,
      synonyms: sql<string[]>`${categories.template}->'synonyms'`
    }).from(categories).orderBy(asc(categories.slug));
    return { rows, tree };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

type Catalog = Awaited<ReturnType<typeof readCatalog>>;
type CatalogOffer = Catalog["rows"][number];

function categoryTrail(id: string, categories: Map<string, Catalog["tree"][number]>) {
  const trail: Catalog["tree"] = [];
  const seen = new Set<string>();
  let category = categories.get(id);
  while (category && !seen.has(category.id)) {
    seen.add(category.id);
    trail.push(category);
    category = category.parentId ? categories.get(category.parentId) : undefined;
  }
  return trail;
}

function stockAndPrice(a: CatalogOffer, b: CatalogOffer) {
  return Number(b.offer.quantity > 0) - Number(a.offer.quantity > 0) ||
    a.offer.pricePoisha - b.offer.pricePoisha || a.offer.id.localeCompare(b.offer.id);
}

function groupCatalog({ rows, tree }: Catalog) {
  const categories = new Map(tree.map(category => [category.id, category]));
  const byId = new Map<string, CatalogOffer[]>();
  for (const row of rows) {
    const group = byId.get(row.product.id);
    if (group) group.push(row);
    else byId.set(row.product.id, [row]);
  }
  return [...byId.values()].map(group => {
    const { product, brand, discovery } = group[0];
    const trail = categoryTrail(product.categoryId, categories);
    const fields = [
      ...(brand ? [brand.name] : []),
      ...trail.flatMap(category => [category.name.en, category.name.bn, ...(category.synonyms ?? [])])
    ];
    return { product, brand, discovery, trail, fields, offers: group.sort(stockAndPrice) };
  });
}

function deliveryFor(row: CatalogOffer, area: string, settings: PricingSettings) {
  if (!row.offer.quantity) return null;
  const quote = priceCart([{
    offerId: row.offer.id, shopId: row.shop.id, unitPoisha: row.offer.pricePoisha, quantity: 1
  }], { area, speed: "standard", payment: "cod", vouchers: [] }, settings);
  const [parcel] = quote.groups;
  return { days: parcel.standardDays, feePoisha: parcel.standardFeePoisha, express: !quote.expressReason, cod: !quote.codReason };
}

type Card = {
  id: string;
  title: string;
  variant: string;
  offerId: string;
  shop: CatalogOffer["shop"];
  origin: CatalogOffer["origin"];
  pricePoisha: number;
  inStock: boolean;
  rating: number | null;
  ratingCount: number;
  delivery: ReturnType<typeof deliveryFor>;
  alternate: { count: number; fromPoisha: number } | null;
};
export type ProductCardData = Card & { photo: string | null };

function cardFor(row: CatalogOffer, alternatives: CatalogOffer[], delivery: Card["delivery"]): Card {
  const competing = alternatives.filter(candidate => candidate.variant.id === row.variant.id &&
    candidate.shop.id !== row.shop.id && candidate.offer.quantity > 0);
  return {
    id: row.product.id, title: row.product.name, variant: row.variant.name,
    offerId: row.offer.id, shop: row.shop, origin: row.origin,
    pricePoisha: row.offer.pricePoisha, inStock: row.offer.quantity > 0,
    rating: row.discovery?.rating ?? null, ratingCount: row.discovery?.count ?? 0, delivery,
    alternate: competing.length ? { count: competing.length, fromPoisha: competing[0].offer.pricePoisha } : null
  };
}

async function addPhotos(cards: Card[]): Promise<ProductCardData[]> {
  if (!cards.length) return [];
  // Read only one approved photo per selected offer and avoid pulling image bytes into search.
  const rows = await getDatabase().selectDistinctOn([offerPhotos.offerId], {
    offerId: offerPhotos.offerId, photo: offerPhotos.id
  }).from(offerPhotos).innerJoin(offers, eq(offers.id, offerPhotos.offerId))
    .innerJoin(shops, eq(shops.id, offers.shopId))
    .where(sql`${publicOfferCondition} and ${inArray(offerPhotos.offerId, [...new Set(cards.map(card => card.offerId))])}`)
    .orderBy(asc(offerPhotos.offerId), asc(offerPhotos.createdAt), asc(offerPhotos.id));
  const photos = new Map(rows.map(row => [row.offerId, `/api/catalog/photos/${row.photo}`]));
  return cards.map(card => ({ ...card, photo: photos.get(card.offerId) ?? null }));
}

export async function searchCatalog(query: SearchQuery) {
  const catalog = await readCatalog();
  const settings = (await currentMarketplacePolicy()).value.pricing;
  const area = query.area && Object.hasOwn(settings.areas, query.area) ? query.area : settings.defaultArea;
  const min = poisha(query.min);
  const max = poisha(query.max);
  const match = buildMatcher(query.q ?? "");
  const groups = groupCatalog(catalog);
  const categoryCounts = new Map<string, number>();
  const matches = groups.flatMap(({ product, offers, trail, discovery, brand, fields }) => {
    if (query.brand && query.brand !== brand?.slug) return [];
    if (query.rating && (discovery?.rating ?? 0) < Number(query.rating) * 100) return [];
    const matchingOffers = offers.flatMap(row => {
      if ((min !== undefined && row.offer.pricePoisha < min) || (max !== undefined && row.offer.pricePoisha > max) ||
        (query.verified && !row.shop.verified) || (query.official && !row.shop.official) ||
        (query.shipFrom && query.shipFrom !== row.origin?.slug)) return [];
      const score = match(product.name, [...fields, row.variant.name, row.shop.name]);
      if (!score) return [];
      const delivery = deliveryFor(row, area, settings);
      if ((query.cod && !delivery?.cod) ||
        (query.delivery === "standard" && !delivery?.days) ||
        (query.delivery === "express" && !delivery?.express) ||
        (query.delivery === "free" && delivery?.feePoisha !== 0)) return [];
      return [{ row, score, delivery }];
    });
    if (!matchingOffers.length) return [];
    for (const category of trail) categoryCounts.set(category.slug, (categoryCounts.get(category.slug) ?? 0) + 1);
    if (query.category && !trail.some(category => category.slug === query.category)) return [];
    const best = matchingOffers.sort((a, b) => b.score - a.score || stockAndPrice(a.row, b.row))[0];
    const card = cardFor(best.row, offers, best.delivery);
    return [{ card, score: best.score, createdAt: product.createdAt.getTime() }];
  });
  const sort = (a: typeof matches[number], b: typeof matches[number]) => {
    if (query.sort === "price-asc") return a.card.pricePoisha - b.card.pricePoisha;
    if (query.sort === "price-desc") return b.card.pricePoisha - a.card.pricePoisha;
    if (query.sort === "rating") return (b.card.rating ?? 0) - (a.card.rating ?? 0) || b.card.ratingCount - a.card.ratingCount;
    if (query.sort === "newest") return b.createdAt - a.createdAt;
    return b.score - a.score || Number(b.card.inStock) - Number(a.card.inStock);
  };
  matches.sort((a, b) => sort(a, b) || a.card.title.localeCompare(b.card.title, "en") || a.card.id.localeCompare(b.card.id));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(Number(query.page ?? 1), pages);
  const firstPage = Math.min(Number(query.from ?? page), page);
  const results = await addPhotos(matches.slice((firstPage - 1) * pageSize, page * pageSize).map(row => row.card));
  const unique = <T extends { slug: string }>(values: (T | null)[]) =>
    [...new Map(values.flatMap(value => value ? [[value.slug, value] as const] : [])).values()].sort((a, b) => a.slug.localeCompare(b.slug));
  return {
    results, firstPage, page, pages, total: matches.length,
    areas: Object.entries(settings.areas).map(([slug, area]) => ({ slug, name: area.label })), area,
    categories: catalog.tree.map(({ id, parentId, slug, name }) => ({ id, parentId, slug, name, count: categoryCounts.get(slug) ?? 0 })),
    brands: unique(catalog.rows.map(row => row.brand)),
    origins: unique(catalog.rows.map(row => row.origin))
  };
}

export async function suggestions(query: string, locale: "en" | "bn") {
  const catalog = await readCatalog();
  const match = buildMatcher(query, true);
  const groups = groupCatalog(catalog);
  const candidates = groups.map(({ product, fields, offers }) => ({
    label: product.name, href: `/catalog/${product.id}`,
    score: offers.reduce((best, row) => Math.max(best, match(product.name, [...fields, row.variant.name, row.shop.name])), 0)
  }));
  const visibleCategories = new Set(groups.flatMap(group => group.trail.map(category => category.id)));
  for (const category of catalog.tree) {
    if (!visibleCategories.has(category.id)) continue;
    candidates.push({
      label: category.name[locale], href: `/catalog?category=${category.slug}`,
      score: match(category.name[locale], [category.name.en, category.name.bn, ...(category.synonyms ?? [])])
    });
  }
  return candidates.filter(candidate => candidate.score).sort((a, b) => b.score - a.score ||
    a.label.localeCompare(b.label, locale) || a.href.localeCompare(b.href)).slice(0, 6)
    .map(({ label, href }) => ({ label, href }));
}

export async function storefrontHome(requestedPage: number, recentIds: string[], featuredIds: string[]) {
  const catalog = await readCatalog();
  const settings = (await currentMarketplacePolicy()).value.pricing;
  const cards = groupCatalog(catalog).map(group => {
    const [row] = group.offers;
    return {
      ...cardFor(row, group.offers, deliveryFor(row, settings.defaultArea, settings)), views: group.discovery?.views ?? 0, created: group.product.createdAt.getTime()
    };
  });
  const available = cards.filter(card => card.inStock);
  available.sort((a, b) => b.views - a.views || b.created - a.created || a.id.localeCompare(b.id));
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(available.length / pageSize)));
  const byId = new Map(cards.map(card => [card.id, card]));
  const select = (ids: string[]) => ids.flatMap(id => { const card = byId.get(id); return card ? [card] : []; });
  const popular = available.slice(0, page * pageSize);
  const recent = select(recentIds).slice(0, 6);
  const featured = select([...new Set(featuredIds)]).filter(card => card.inStock);
  const photos = await addPhotos([...popular, ...recent, ...featured]);
  return {
    categories: catalog.tree.filter(category => !category.parentId).slice(0, 8),
    popular: photos.slice(0, popular.length), recent: photos.slice(popular.length, popular.length + recent.length),
    featured: photos.slice(popular.length + recent.length), page, hasMore: page * pageSize < available.length,
    area: settings.areas[settings.defaultArea].label
  };
}

export async function recordProductView(id: string) {
  await getDatabase().execute(sql`insert into ${productDiscovery} (product_id, views)
    select ${variants.productId}, 1 from ${variants}
    inner join ${offers} on ${offers.variantId} = ${variants.id}
    inner join ${shops} on ${shops.id} = ${offers.shopId}
    where ${variants.productId} = ${id} and ${publicOfferCondition} limit 1
    on conflict (product_id) do update set views = least(${productDiscovery.views}::bigint + 1, 2147483647)`);
}

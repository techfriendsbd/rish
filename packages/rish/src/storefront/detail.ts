import { desc, eq, inArray } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { purchaseReviews } from "@rish/db/order-schema";
import { productDiscovery, shopPerformance } from "@rish/db/storefront-schema";
import { publicCatalog } from "../catalog/service";
import { getPricingSettings } from "../cart/settings";
import { priceCart } from "../cart/pricing";
import { draftRankingWeights, rankOffers, rankingWeightsSchema, type BuyNowIntent } from "./detail-contracts";

export function getRankingWeights() {
  return rankingWeightsSchema.parse({ ...draftRankingWeights,
    ...(process.env.RISH_OFFER_RANKING_WEIGHTS ? JSON.parse(process.env.RISH_OFFER_RANKING_WEIGHTS) : {}) });
}

export async function readProductDetail(productId: string, requestedArea?: string) {
  const rows = await publicCatalog(productId);
  if (!rows.length) return null;
  const db = getDatabase();
  const settings = getPricingSettings();
  const area = requestedArea && Object.hasOwn(settings.areas, requestedArea) ? requestedArea : settings.defaultArea;
  const [ratings, performance, reviews] = await Promise.all([
    db.select().from(productDiscovery).where(eq(productDiscovery.productId, productId)),
    db.select().from(shopPerformance).where(inArray(shopPerformance.shopId, [...new Set(rows.map(row => row.shop.id))])),
    db.select({ rating: purchaseReviews.rating, body: purchaseReviews.body, createdAt: purchaseReviews.createdAt }).from(purchaseReviews).where(eq(purchaseReviews.productId, productId)).orderBy(desc(purchaseReviews.createdAt)).limit(30)
  ]);
  const byShop = new Map(performance.map(row => [row.shopId, row]));
  const offers = rankOffers(rows.map(row => {
    const lines = [{ offerId: row.offer.id, shopId: row.shop.id, quantity: 1, unitPoisha: row.offer.pricePoisha }];
    const quote = priceCart(lines, { area, speed: "standard", payment: "cod", vouchers: [] }, settings);
    const parcel = quote.groups[0];
    const promotions = settings.enabledPayments.flatMap(payment => {
      const result = priceCart(lines, { area, speed: "standard", payment, vouchers: [] }, settings);
      return result.promotionPoisha > 0 ? [{ payment, discountPoisha: result.promotionPoisha }] : [];
    });
    return { ...row, performance: byShop.get(row.shop.id) ?? null, promotions,
      delivery: { standardDays: parcel.standardDays, expressDays: parcel.expressDays,
        standardFeePoisha: parcel.standardFeePoisha, expressFeePoisha: parcel.standardFeePoisha === null || !parcel.expressDays ?
          null : parcel.standardFeePoisha + settings.expressSurchargePoisha,
        cod: !quote.codReason, dispatchCutoff: settings.shopDispatchCutoffs[row.shop.id] ?? null, deliveredPoisha: parcel.standardFeePoisha === null ? null : row.offer.pricePoisha + parcel.standardFeePoisha } };
  }), getRankingWeights());
  return { product: rows[0].product, brand: rows[0].brand, category: rows[0].category, offers,
    defaultOfferId: offers[0].offer.id, rating: ratings[0]?.ratingHundredths ?? null, ratingCount: ratings[0]?.ratingCount ?? 0,
    reviews, area, areas: Object.entries(settings.areas).map(([id, value]) => ({ id, label: value.label })) };
}

export type ProductDetailData = NonNullable<Awaited<ReturnType<typeof readProductDetail>>>;
export type DetailOffer = ProductDetailData["offers"][number];

// Checkout consumes only the intent and resolves its offer and current price on
// the server. No cart write or stock hold is performed by this read.
export async function resolveBuyNow(intent: BuyNowIntent) {
  const detail = await readProductDetail(intent.productId, intent.area);
  const row = detail?.offers.find(row => row.offer.id === intent.offerId && row.variant.id === intent.variantId);
  if (!row) return { error: "missing" as const };
  if (row.offer.quantity < intent.quantity) return { error: "stock" as const, row };
  if (row.offer.pricePoisha !== intent.expectedPricePoisha) return { error: "price" as const, row };
  const line = { offerId: row.offer.id, shopId: row.shop.id, quantity: intent.quantity, unitPoisha: row.offer.pricePoisha };
  const settings = getPricingSettings();
  const quote = priceCart([line], { area: intent.area, speed: "standard", payment: settings.enabledPayments[0] ?? "online", vouchers: [] }, settings);
  return { row, line, quote };
}

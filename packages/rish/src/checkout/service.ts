import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { carts, type StoredCartLine } from "@rish/db/cart-schema";
import { offers, inventory, products } from "@rish/db/catalog-schema";
import { checkoutQuotes, orders, subOrders, stockReservations, paymentAttempts, paymentExceptions, type OrderLine, type DeliveryDates, type ParcelAmounts } from "@rish/db/order-schema";
import type { IdentityTransaction } from "../auth/identity-store";
import { liveOffers, lockCart, type CartOwner } from "../cart/service";
import { priceCart } from "../cart/pricing";
import type { PricingSettings } from "../cart/settings";
import { currentMarketplacePolicy } from "../marketplace/current";
import { paymentMethod, type QuoteInput } from "../cart/contracts";
import { checkoutRequestSchema, quoteLifetimeMs, holdLifetimeMs, type CheckoutRequest, type CheckoutSource } from "./contracts";
import { districtId } from "./geography";
import { onlineAmountAllowed, paymentGatewayAvailable } from "../payments/sslcommerz";

import { ownerKey, buyerOrderCondition } from "../fulfillment/access";
import { settlementSnapshot } from "../finance/calculate";
import type { Locale } from "../i18n";
const cartCondition = (owner: CartOwner) => "accountId" in owner ? eq(carts.accountId, owner.accountId) : eq(carts.guestId, owner.guest.id);

type Reader = IdentityTransaction | ReturnType<typeof getDatabase>;
type CheckoutLine = OrderLine & { stock: number; available: boolean; priorPricePoisha: number };
type Price = ReturnType<typeof priceCart>;
type PaymentReasons = Record<QuoteInput["payment"], Price["paymentReason"]>;

function deliveryDates(days: [number, number], now: Date): DeliveryDates {
  // Draft D-11 calendar: business days are Sunday–Thursday, with Dhaka-local dates.
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  function advance(count: number) {
    const day = new Date(date + "T12:00:00Z");
    while (count > 0) {
      day.setUTCDate(day.getUTCDate() + 1);
      if (day.getUTCDay() !== 5 && day.getUTCDay() !== 6) count--;
    }
    return day.toISOString().slice(0, 10);
  }
  return [advance(days[0]), advance(days[1])];
}

async function readSelection(db: Reader, owner: CartOwner | null, source: CheckoutSource, lockedCart?: typeof carts.$inferSelect) {
  let stored: StoredCartLine[] = [];
  let options: Partial<QuoteInput> = {};
  if (source.intent === "cart") {
    const cart = lockedCart ?? (owner ? (await db.select().from(carts).where(and(cartCondition(owner), isNull(carts.mergedAt))))[0] : undefined);
    if (cart && !cart.mergedAt && (!cart.expiresAt || cart.expiresAt > new Date())) {
      stored = cart.lines;
      options = cart.options;
    }
  } else {
    const selection = source.selection;
    const offer = (await liveOffers(db, [selection.offerId])).get(selection.offerId);
    if (offer && offer.productId === selection.productId && offer.variantId === selection.variantId) {
      stored = [{ ...offer, pricePoisha: selection.expectedPricePoisha, quantity: selection.quantity }];
    }
    options = { area: selection.area };
  }
  const live = await liveOffers(db, stored.map(row => row.offerId));
  const lines: CheckoutLine[] = stored.map(row => {
    const offer = live.get(row.offerId);
    return {
      offerId: row.offerId, productId: offer?.productId ?? row.productId, variantId: offer?.variantId ?? "",
      name: offer?.name ?? row.name, variant: offer?.variant ?? row.variant, shopId: offer?.shopId ?? row.shopId,
      shopName: offer?.shopName ?? row.shopName, quantity: row.quantity, pricePoisha: offer?.pricePoisha ?? row.pricePoisha,
      priorPricePoisha: row.pricePoisha, stock: offer?.stock ?? 0, available: Boolean(offer && offer.variantId)
    };
  }).sort((a, b) => a.offerId.localeCompare(b.offerId));
  return { lines, options };
}

function calculate(lines: CheckoutLine[], input: QuoteInput, settings: PricingSettings, now = new Date()) {
  const billable = lines.filter(line => line.available && line.stock >= line.quantity)
    .map(line => ({ ...line, unitPoisha: line.pricePoisha }));
  const pricing = priceCart(billable, input, settings);
  const gatewayAvailable = paymentGatewayAvailable();
  const paymentReasons = Object.fromEntries(paymentMethod.options.map(payment => {
    const result = priceCart(billable, { ...input, payment }, settings);
    const reason = result.paymentReason ?? (payment !== "cod" && !gatewayAvailable ? "disabled" :
      payment !== "cod" && result.totalPoisha !== null && !onlineAmountAllowed(result.totalPoisha) ? "orderLimit" : null);
    return [payment, reason];
  })) as PaymentReasons;
  const parcels = pricing.groups.map(group => ({
    ...group, shopName: lines.find(line => line.shopId === group.shopId)!.shopName,
    dates: group.estimatedBusinessDays ? deliveryDates(group.estimatedBusinessDays, now) : null
  }));
  const ready = lines.length > 0 && lines.every(line => line.available && line.stock >= line.quantity) &&
    pricing.totalPoisha !== null && !paymentReasons[input.payment] && !pricing.voucherResults.some(result => result.reason);
  return { lines, pricing, parcels, paymentReasons, ready };
}
export type CheckoutView = ReturnType<typeof calculate>;
export type CheckoutQuote = CheckoutView & { id: string; expiresAt: string };

export async function checkoutPreview(owner: CartOwner | null, source: CheckoutSource) {
  return getDatabase().transaction(async tx => {
    const { lines, options } = await readSelection(tx, owner, source);
    const settings = (await currentMarketplacePolicy(tx)).value.pricing;
    return calculate(lines, {
      area: options.area ?? settings.defaultArea, speed: options.speed ?? "standard",
      payment: options.payment ?? settings.enabledPayments[0] ?? "online", vouchers: options.vouchers ?? []
    }, settings);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

function quoteView(selection: Awaited<ReturnType<typeof readSelection>>, request: CheckoutRequest, settings: PricingSettings, now: Date) {
  return calculate(selection.lines, {
    area: districtId(request.address.district), speed: request.speed, payment: request.payment,
    vouchers: selection.options.vouchers ?? []
  }, settings, now);
}

function fingerprint(view: CheckoutView) {
  return createHash("sha256").update(JSON.stringify(view)).digest("hex");
}

async function saveQuote(tx: IdentityTransaction, owner: CartOwner, request: CheckoutRequest, view: CheckoutView, now: Date): Promise<CheckoutQuote> {
  const expiresAt = new Date(now.getTime() + quoteLifetimeMs);
  const [quote] = await tx.insert(checkoutQuotes).values({
    ownerKey: ownerKey(owner), request, fingerprint: fingerprint(view), expiresAt
  }).returning({ id: checkoutQuotes.id });
  return { ...view, id: quote.id, expiresAt: expiresAt.toISOString() };
}

export async function issueCheckoutQuote(owner: CartOwner, request: CheckoutRequest) {
  // Also catch overdue holds when the worker is restarting.
  await getDatabase().execute(sql`select rish_order.expire_holds()`);
  return getDatabase().transaction(async tx => {
    const now = new Date();
    const selection = await readSelection(tx, owner, request.source);
    return saveQuote(tx, owner, request, quoteView(selection, request, (await currentMarketplacePolicy(tx)).value.pricing, now), now);
  }, { isolationLevel: "repeatable read" });
}

function parcelAmounts(group: ParcelAmounts): ParcelAmounts {
  const { subtotalPoisha, standardFeePoisha, expressPoisha, codPoisha, shopDiscountPoisha, platformDiscountPoisha, promotionPoisha, totalPoisha } = group;
  return { subtotalPoisha, standardFeePoisha, expressPoisha, codPoisha, shopDiscountPoisha, platformDiscountPoisha, promotionPoisha, totalPoisha };
}

export type PlacementResult =
  | { orderId: string }
  | { error: "missing" | "invalid" }
  | { error: "changed" | "expired" | "unavailable"; quote: CheckoutQuote };

export async function placeCheckout(owner: CartOwner, quoteId: string, locale: Locale = "en"): Promise<PlacementResult> {
  return getDatabase().transaction(async tx => {
    // Same transaction lock as catalog edits, moderation and the expiry function.
    // The owner/cart lock also serializes cart edits and sign-in merges.
    await tx.execute(sql`select rish_order.expire_holds()`);
    const key = ownerKey(owner);
    const [existing] = await tx.select({ id: orders.id }).from(orders).where(and(eq(orders.quoteId, quoteId), eq(orders.ownerKey, key)));
    if (existing) return { orderId: existing.id };
    const [quote] = await tx.select().from(checkoutQuotes).where(and(eq(checkoutQuotes.id, quoteId), eq(checkoutQuotes.ownerKey, key))).for("update");
    if (!quote) return { error: "missing" };
    const request = checkoutRequestSchema.parse(quote.request);
    // A retry is identified by the accepted quote, including for unpaid orders.
    // A fresh quote can represent a different item, address or payment method.
    const cart = request.source.intent === "cart" ? await lockCart(tx, owner) : undefined;
    const selection = await readSelection(tx, owner, request.source, cart);
    const now = new Date();
    const policy = await currentMarketplacePolicy(tx);
    const view = quoteView(selection, request, policy.value.pricing, now);
    const error = quote.expiresAt <= now ? "expired" : quote.fingerprint !== fingerprint(view) ? "changed" : !view.ready ? "unavailable" : null;
    if (error) return { error, quote: await saveQuote(tx, owner, request, view, now) };

    const online = request.payment !== "cod";
    const status = online ? "pending_payment" : "placed";
    const holdExpiresAt = online ? new Date(now.getTime() + holdLifetimeMs) : null;
    const totalPoisha = view.pricing.totalPoisha!;
    const [order] = await tx.insert(orders).values({
      quoteId, settingsVersionId: policy.id, ownerKey: key, accountId: "accountId" in owner ? owner.accountId : null, source: request.source.intent,
      address: request.address, speed: request.speed, paymentMethod: request.payment, vouchers: view.pricing.input.vouchers,
      status, locale, totalPoisha, amounts: parcelAmounts(view.pricing), holdExpiresAt, createdAt: now
    }).returning({ id: orders.id });

    const categories = new Map((await tx.select({ id: products.id, categoryId: products.categoryId }).from(products)
      .where(inArray(products.id, [...new Set(view.lines.map(line => line.productId))]))).map(row => [row.id, row.categoryId]));
    const financeSettings = policy.value.finance;
    for (const parcel of view.parcels) {
      const lines = view.lines.filter(line => line.shopId === parcel.shopId).map(({ offerId, productId, variantId, name, variant, shopId, shopName, quantity, pricePoisha }) =>
        ({ offerId, productId, variantId, name, variant, shopId, shopName, quantity, pricePoisha }));
      await tx.insert(subOrders).values({
        orderId: order.id, shopId: parcel.shopId, shopName: parcel.shopName, address: request.address, status,
        lines, returnWindowDays: policy.value.returnWindowDays, amounts: parcelAmounts(parcel),
        settlementSnapshot: settlementSnapshot(lines, parcelAmounts(parcel), request.payment, categories, financeSettings, "checkout", now), totalPoisha: parcel.totalPoisha!, deliveryDates: parcel.dates!
      });
    }
    for (const line of view.lines) {
      const updated = await tx.update(inventory).set({ quantity: sql`${inventory.quantity} - ${line.quantity}` })
        .where(and(eq(inventory.offerId, line.offerId), sql`${inventory.quantity} >= ${line.quantity}`)).returning({ offerId: inventory.offerId });
      if (!updated.length) throw new Error("Inventory changed during reservation.");
      // Invalidate a vendor's already-open stock editor after inventory changes.
      await tx.update(offers).set({ revision: sql`${offers.revision} + 1` }).where(eq(offers.id, line.offerId));
    }
    await tx.insert(stockReservations).values(view.lines.map(line => ({
      orderId: order.id, offerId: line.offerId, quantity: line.quantity, status: online ? "held" as const : "committed" as const, expiresAt: holdExpiresAt
    })));
    if (online) {
      await tx.insert(paymentAttempts).values({ orderId: order.id, method: request.payment, amountPoisha: totalPoisha });
    } else if (cart) {
      await tx.update(carts).set({ lines: [], mergeNotice: [], options: { ...cart.options, vouchers: [] } }).where(eq(carts.id, cart.id));
    }
    return { orderId: order.id };
  });
}

export async function readOrder(owner: CartOwner, id: string) {
  await getDatabase().execute(sql`select rish_order.expire_holds()`);
  return getDatabase().transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, id), buyerOrderCondition(owner)));
    if (!order) return null;
    const parcels = await tx.select().from(subOrders).where(eq(subOrders.orderId, id)).orderBy(subOrders.shopId);
    const attempts = await tx.select().from(paymentAttempts).where(eq(paymentAttempts.orderId, id));
    const [exception] = await tx.select({ id: paymentExceptions.id }).from(paymentExceptions)
      .innerJoin(paymentAttempts, eq(paymentExceptions.attemptId, paymentAttempts.id))
      .where(eq(paymentAttempts.orderId, id)).limit(1);
    return { order, parcels, attempts, needsReview: Boolean(exception) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

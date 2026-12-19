import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { carts, type StoredCartLine, type StoredMergeLine } from "@rish/db/cart-schema";
import { inventory, offers, products, variants } from "@rish/db/catalog-schema";
import { shops } from "@rish/db/vendor-schema";
import type { GuestSession } from "../auth/contracts";
import type { IdentityTransaction } from "../auth/identity-store";
import { publicOfferCondition } from "../catalog/visibility";
import { maxCartLines, maxCartQuantity, type CartError, type CartMutation, type QuoteInput } from "./contracts";
import { priceCart } from "./pricing";
import type { PricingSettings } from "./settings";
import { currentMarketplacePolicy } from "../marketplace/current";

export type CartOwner = { accountId: string } | { guest: GuestSession };
type Reader = ReturnType<typeof getDatabase> | IdentityTransaction;
type StoredCart = typeof carts.$inferSelect;
const ownedBy = (owner: CartOwner) => "accountId" in owner ? eq(carts.accountId, owner.accountId) : eq(carts.guestId, owner.guest.id);

export async function liveOffers(db: Reader, ids: string[]) {
  if (!ids.length) return new Map<string, Offer & { variantId: string }>();
  const rows = await db.select({
    offerId: offers.id, pricePoisha: offers.pricePoisha, stock: inventory.quantity,
    shopId: shops.id, shopName: shops.name, productId: products.id, name: products.name, variant: variants.name, variantId: variants.id
  }).from(offers).innerJoin(inventory, eq(inventory.offerId, offers.id))
    .innerJoin(variants, eq(offers.variantId, variants.id)).innerJoin(products, eq(variants.productId, products.id))
    .innerJoin(shops, eq(offers.shopId, shops.id)).where(and(publicOfferCondition, inArray(offers.id, ids)));
  return new Map(rows.map(row => [row.offerId, row]));
}
type Offer = Omit<StoredCartLine, "quantity"> & { stock: number };

function storedLine(offer: Offer, quantity: number, pricePoisha = offer.pricePoisha): StoredCartLine {
  const { offerId, productId, name, variant, shopId, shopName } = offer;
  return { offerId, productId, name, variant, shopId, shopName, quantity, pricePoisha };
}

function renderCart(cart: Pick<StoredCart, "lines" | "options" | "mergeNotice"> | undefined, live: Map<string, Offer>, settings: PricingSettings, input?: QuoteInput) {
  const options: QuoteInput = input ?? {
    area: settings.defaultArea, speed: "standard", payment: settings.enabledPayments[0] ?? "online", vouchers: [], ...cart?.options
  };
  const lines = (cart?.lines ?? []).map(line => {
    const offer = live.get(line.offerId);
    const stock = offer?.stock ?? 0;
    const unitPoisha = offer?.pricePoisha ?? line.pricePoisha;
    return { ...line, name: offer?.name ?? line.name, variant: offer?.variant ?? line.variant,
      shopName: offer?.shopName ?? line.shopName, unitPoisha, stock, billableQuantity: Math.min(stock, line.quantity),
      unavailable: !offer || stock === 0, outOfStock: Boolean(offer && stock === 0), priceChanged: Boolean(offer && unitPoisha !== line.pricePoisha) };
  });
  const pricing = priceCart(lines.filter(line => line.billableQuantity > 0)
    .map(line => ({ ...line, quantity: line.billableQuantity })), options, settings);
  const byShop = new Map<string, typeof lines>();
  for (const line of lines) {
    const group = byShop.get(line.shopId);
    if (group) group.push(line);
    else byShop.set(line.shopId, [line]);
  }
  const groups = Array.from(byShop, ([shopId, items]) => ({
    shopId, shopName: items[0].shopName, items, pricing: pricing.groups.find(group => group.shopId === shopId) ?? null
  }));
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  return {
    count, groups, pricing,
    deliverySettings: { freeStandardFromPoisha: settings.freeStandardFromPoisha, areas: settings.areas, enabledPayments: settings.enabledPayments },
    mergeNotice: cart?.mergeNotice ?? [],
    ready: count > 0 && pricing.totalPoisha !== null && !pricing.voucherResults.some(result => result.reason) &&
      lines.every(line => !line.unavailable && !line.priceChanged && line.quantity <= line.stock)
  };
}

export type CartView = ReturnType<typeof renderCart>;

export async function getCart(owner: CartOwner | null, input?: QuoteInput) {
  if (!owner) return renderCart(undefined, new Map(), (await currentMarketplacePolicy()).value.pricing, input);
  return getDatabase().transaction(async tx => {
    const [row] = await tx.select().from(carts).where(and(ownedBy(owner), isNull(carts.mergedAt)));
    const cart = row && (!row.expiresAt || row.expiresAt > new Date()) ? row : undefined;
    return renderCart(cart, await liveOffers(tx, cart?.lines.map(line => line.offerId) ?? []), (await currentMarketplacePolicy(tx)).value.pricing, input);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function getCartCount(owner: CartOwner | null) {
  if (!owner) return 0;
  const [row] = await getDatabase().select({ lines: carts.lines, expiresAt: carts.expiresAt }).from(carts)
    .where(and(ownedBy(owner), isNull(carts.mergedAt)));
  if (!row || (row.expiresAt && row.expiresAt <= new Date())) return 0;
  return row.lines.reduce((count, line) => count + line.quantity, 0);
}

export async function lockCart(tx: IdentityTransaction, owner: CartOwner) {
  await tx.insert(carts).values("accountId" in owner ? owner : {
    guestId: owner.guest.id, expiresAt: owner.guest.expiresAt
  }).onConflictDoNothing();
  const [cart] = await tx.select().from(carts).where(ownedBy(owner)).for("update");
  return cart;
}

export function mergeLines(account: StoredCartLine[], guest: StoredCartLine[], live: Map<string, Offer>) {
  const lines = new Map(account.map(line => [line.offerId, line]));
  const notice: StoredMergeLine[] = [];
  for (const incoming of guest) {
    const prior = lines.get(incoming.offerId);
    const offer = live.get(incoming.offerId);
    const stock = offer?.stock ?? 0;
    const requested = Math.max(prior?.quantity ?? 0, incoming.quantity);
    const full = !prior && lines.size >= maxCartLines;
    const quantity = Math.min(stock, requested);
    const added = Math.max(0, quantity - (prior?.quantity ?? 0));
    if (offer && quantity > 0 && !full) {
      lines.set(incoming.offerId, storedLine(offer, quantity, (prior ?? incoming).pricePoisha));
    }
    notice.push({ offerId: incoming.offerId, name: incoming.name, variant: incoming.variant, shopName: incoming.shopName,
      added: full ? 0 : added, requested, available: stock, unavailable: !stock,
      capped: stock > 0 && quantity < requested, full });
  }
  return { lines: [...lines.values()], notice };
}

// Invoked inside the identity transaction, before issuing the browser cookie.
export async function mergeGuestCart(tx: IdentityTransaction, accountId: string, guest: GuestSession) {
  if (guest.expiresAt <= new Date()) return;
  const account = await lockCart(tx, { accountId });
  const incoming = await lockCart(tx, { guest });
  if (incoming.mergedAt || guest.expiresAt <= new Date()) return;
  if (incoming.lines.length) {
    const live = await liveOffers(tx, incoming.lines.map(line => line.offerId));
    const merged = mergeLines(account.lines, incoming.lines, live);
    const wasEmpty = !account.lines.length;
    await tx.update(carts).set({ lines: merged.lines, mergeNotice: merged.notice,
      options: wasEmpty ? incoming.options : account.options }).where(eq(carts.id, account.id));
  }
  // The emptied row prevents concurrent requests holding the old guest cookie from restoring the cart.
  await tx.update(carts).set({ lines: [], options: {}, mergedAt: new Date() }).where(eq(carts.id, incoming.id));
}

type MutationResult = { cart: CartView; error?: CartError };
export async function mutateCart(owner: CartOwner, mutation: CartMutation): Promise<MutationResult> {
  return getDatabase().transaction(async tx => {
    const cart = await lockCart(tx, owner);
    const ids = cart.lines.map(line => line.offerId);
    if ("offerId" in mutation) ids.push(mutation.offerId);
    const live = await liveOffers(tx, ids);
    const settings = (await currentMarketplacePolicy(tx)).value.pricing;
    const current = () => renderCart(cart, live, settings);
    const fail = (error: CartError) => ({ error, cart: current() });
    if (cart.mergedAt || (cart.expiresAt && cart.expiresAt <= new Date())) return fail("unavailable");
    if (cart.expiresAt) {
      const expired = tx.select({ id: carts.id }).from(carts).where(lt(carts.expiresAt, new Date()))
        .limit(100).for("update", { skipLocked: true });
      await tx.delete(carts).where(inArray(carts.id, expired));
    }

    const lines = new Map(cart.lines.map(line => [line.offerId, line]));
    const next = { ...cart, options: { ...cart.options } };
    switch (mutation.action) {
      case "add":
      case "set": {
        const existing = lines.get(mutation.offerId);
        const offer = live.get(mutation.offerId);
        if (mutation.action === "set" && !existing) return fail("missing");
        if (!offer) return fail("missing");
        if (mutation.action === "add" && mutation.expectedPricePoisha !== undefined &&
            mutation.expectedPricePoisha !== offer.pricePoisha) return fail("price");
        const quantity = mutation.quantity + (mutation.action === "add" ? existing?.quantity ?? 0 : 0);
        if (quantity > offer.stock) return fail("stock");
        if (quantity > maxCartQuantity || (!existing && lines.size >= maxCartLines)) return fail("limit");
        lines.set(offer.offerId, storedLine(offer, quantity, existing?.pricePoisha));
        break;
      }
      case "acceptPrice": {
        const existing = lines.get(mutation.offerId);
        const offer = live.get(mutation.offerId);
        if (!existing || !offer) return fail("missing");
        if (offer.pricePoisha !== mutation.pricePoisha) return fail("price");
        lines.set(offer.offerId, storedLine(offer, existing.quantity));
        break;
      }
      case "remove": lines.delete(mutation.offerId); break;
      case "options": Object.assign(next.options, mutation.options); break;
      case "applyVoucher": {
        const vouchers = next.options.vouchers ?? [];
        next.options.vouchers = [...new Set([...vouchers, mutation.code])];
        const reason = renderCart(next, live, settings).pricing.voucherResults.find(result => result.code === mutation.code)?.reason;
        if (reason) return fail(reason);
        break;
      }
      case "removeVoucher":
        next.options.vouchers = (next.options.vouchers ?? []).filter(code => code !== mutation.code);
        break;
      case "dismissMerge": next.mergeNotice = []; break;
    }
    next.lines = [...lines.values()];
    await tx.update(carts).set({ lines: next.lines, options: next.options, mergeNotice: next.mergeNotice }).where(eq(carts.id, cart.id));
    return { cart: renderCart(next, live, settings) };
  });
}

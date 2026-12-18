import { ensureGuestSession, getAppSession, getGuestSession } from "../auth/browser-session";
import type { CartMutation, QuoteInput } from "./contracts";
import { getCart, mutateCart, type CartOwner } from "./service";

export async function currentCartOwner(createGuest = false): Promise<CartOwner | null> {
  const account = await getAppSession("customer");
  if (account) return { accountId: account.accountId };
  const guest = createGuest ? await ensureGuestSession() : await getGuestSession();
  return guest ? { guest } : null;
}

export async function freshCartQuote(input: QuoteInput) {
  return getCart(await currentCartOwner(), input);
}

export async function updateCurrentCart(mutation: CartMutation) {
  const owner = await currentCartOwner(mutation.action === "add");
  if (!owner) return { error: "unavailable" as const, cart: await getCart(null) };
  return mutateCart(owner, mutation);
}

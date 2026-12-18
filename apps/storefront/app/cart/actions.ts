"use server";

import { revalidatePath } from "next/cache";
import { updateCurrentCart } from "@rish/core/cart";
import { cartMutation, type CartError, type CartMutation } from "@rish/core/cart/contracts";

export type CartIntent = CartMutation | { action: "set"; offerId: string } | { action: "options" } | { action: "applyVoucher" };
type ActionState = { error?: CartError; saved?: boolean };

export async function changeCart(intent: CartIntent, _state: ActionState, data: FormData): Promise<ActionState> {
  const value = data.get("quantity")?.toString().replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));
  const quantity = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : undefined;
  const mutation =
    intent.action === "set" ? { ...intent, quantity } :
    intent.action === "options" ? { action: "options", options: { area: data.get("area"), speed: data.get("speed"), payment: data.get("payment") } } :
    intent.action === "applyVoucher" ? { action: "applyVoucher", code: data.get("code") } : intent;
  const parsed = cartMutation.safeParse(mutation);
  if (!parsed.success) return { error: "invalid" };
  try {
    const result = await updateCurrentCart(parsed.data);
    revalidatePath("/", "layout");
    return result.error ? { error: result.error } : { saved: true };
  } catch {
    console.error("Cart update failed.");
    return { error: "unavailable" };
  }
}

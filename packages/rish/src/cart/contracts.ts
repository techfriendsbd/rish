import { z } from "zod";

export const maxCartLines = 100;
export const maxCartQuantity = 10_000;
export const paymentMethod = z.enum(["online", "cod", "bkash", "nagad", "rocket", "card"]);
export const voucherCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,32}$/);
export const areaId = z.string().regex(/^[a-z0-9-]{1,48}$/);
export const quoteInput = z.object({
  area: areaId,
  speed: z.enum(["standard", "express"]),
  payment: paymentMethod,
  vouchers: z.array(voucherCode).max(maxCartLines + 1)
}).strict();

const offerId = z.uuid();
const quantity = z.number().int().min(1).max(maxCartQuantity);
export const cartMutation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), offerId, quantity, expectedPricePoisha: z.number().int().positive().optional() }).strict(),
  z.object({ action: z.literal("set"), offerId, quantity }).strict(),
  z.object({ action: z.literal("acceptPrice"), offerId, pricePoisha: z.number().int().positive() }).strict(),
  z.object({ action: z.literal("remove"), offerId }).strict(),
  z.object({ action: z.literal("options"), options: quoteInput.omit({ vouchers: true }) }).strict(),
  z.object({ action: z.literal("applyVoucher"), code: voucherCode }).strict(),
  z.object({ action: z.literal("removeVoucher"), code: voucherCode }).strict(),
  z.object({ action: z.literal("dismissMerge") }).strict()
]);

export type QuoteInput = z.infer<typeof quoteInput>;
export type CartMutation = z.infer<typeof cartMutation>;
export type CartError = "invalid" | "unavailable" | "stock" | "price" | "missing" | "limit" |
  "unknownVoucher" | "voucherScope" | "voucherMinimum" | "voucherDuplicate";

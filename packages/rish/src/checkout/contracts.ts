import { z } from "zod";
import { checkoutEmailSchema } from "../auth/contracts";
import { paymentMethod } from "../cart/contracts";
import { buyNowIntentSchema } from "../storefront/detail-contracts";
import { divisions } from "./geography";

const text = (max: number) => z.string().trim().min(1).max(max);
const phone = z.string().trim().transform(value => value.replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6))
  .replace(/[\s-]/g, "").replace(/^(?:\+?88)?(01)/, "+8801"))
  .pipe(z.string().regex(/^\+8801[3-9]\d{8}$/));

export const addressSchema = z.object({
  name: text(120), email: checkoutEmailSchema, phone, division: text(64), district: text(64),
  area: text(120), addressLine: text(500)
}).strict().superRefine(({ division, district }, ctx) => {
  const region = divisions.find(row => row.en === division);
  if (!region) ctx.addIssue({ code: "custom", path: ["division"], message: "division" });
  if (!region?.districts.some(([en]) => en === district)) ctx.addIssue({ code: "custom", path: ["district"], message: "district" });
});

export const checkoutSourceSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("cart") }).strict(),
  z.object({ intent: z.literal("buy-now"), selection: buyNowIntentSchema }).strict()
]);
export const checkoutRequestSchema = z.object({
  source: checkoutSourceSchema,
  address: addressSchema,
  speed: z.enum(["standard", "express"]),
  payment: paymentMethod
}).strict();
export const paymentOrderSchema = z.object({ orderId: z.uuid() }).strict();
export const placementSchema = z.object({ quoteId: z.uuid() }).strict();
export type CheckoutSource = z.infer<typeof checkoutSourceSchema>;
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;
export const quoteLifetimeMs = 10 * 60_000;
export const holdLifetimeMs = 15 * 60_000;

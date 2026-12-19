import { z } from "zod";

const text = (length: number) => z.string().trim().min(1).max(length);
const positiveMoney = z.number().int().min(1).max(2_147_483_647);
export const financeActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("record_cod"), parcelId: z.uuid().optional(), provider: text(100), reference: text(160), amountPoisha: positiveMoney }).strict(),
  z.object({ action: z.literal("match_cod"), collectionId: z.uuid(), parcelId: z.uuid().nullable(), reason: text(1000) }).strict(),
  z.object({ action: z.literal("adjust"), parcelId: z.uuid(), reference: text(160), amountPoisha: z.number().int()
    .min(-2_147_483_647).max(2_147_483_647).refine(v => v !== 0), reason: text(1000) }).strict(),
  z.object({ action: z.literal("review_exception"), exceptionId: z.uuid(), note: text(1000) }).strict(),
  z.object({ action: z.literal("confirm_policy"), parcelId: z.uuid(), reason: text(1000) }).strict(),
  z.object({ action: z.literal("prepare"), cutoff: z.iso.date() }).strict()
]);
export type FinanceAction = z.infer<typeof financeActionSchema>;

export function parseAdjustmentPoisha(value: string) {
  const normalized = value.trim().replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6));
  if (!/^-?\d{1,8}(\.\d{1,2})?$/.test(normalized)) return null;
  const negative = normalized.startsWith("-");
  const [whole, fraction = ""] = normalized.replace(/^-/, "").split(".");
  const amount = (Number(whole) * 100 + Number(fraction.padEnd(2, "0"))) * (negative ? -1 : 1);
  return Number.isSafeInteger(amount) ? amount : null;
}

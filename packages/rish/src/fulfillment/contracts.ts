import { z } from "zod";
import type { ParcelState } from "@rish/db/order-schema";

const note = z.string().trim().min(1).max(1000);
const trackingUrl = z.url({ protocol: /^https$/ }).max(2048).refine(value => {
  const url = new URL(value);
  return !url.username && !url.password;
});
export const trackingSchema = z.object({
  courier: z.string().trim().min(1).max(100),
  number: z.string().trim().min(1).max(120),
  url: trackingUrl.optional()
}).strict();
export const parcelActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["confirm", "pack", "deliver", "approve_return", "receive_return", "clear_exception", "approve_refund"]) }).strict(),
  z.object({ action: z.literal("ship"), tracking: trackingSchema }).strict(),
  z.object({ action: z.enum(["cancel", "request_return", "decline_return"]), reason: note }).strict(),
  z.object({ action: z.literal("exception"), reason: note, reasonCode: z.literal("cod_refusal").optional() }).strict(),
  z.object({ action: z.literal("record_refund"), reference: note }).strict(),
  z.object({ action: z.literal("review"), offerId: z.uuid(), rating: z.number().int().min(1).max(5), body: z.string().trim().min(1).max(1000) }).strict()
]);
export type ParcelAction = z.infer<typeof parcelActionSchema>;
export type ParcelActionName = ParcelAction["action"];
export const supportActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), subject: z.string().trim().min(1).max(160), note, parcelId: z.uuid().optional() }).strict(),
  z.object({ action: z.enum(["note", "resolve", "reopen"]), caseId: z.uuid(), note }).strict(),
  z.object({ action: z.literal("assign"), caseId: z.uuid(), note, ownerId: z.uuid().optional() }).strict()
]);
export type SupportAction = z.infer<typeof supportActionSchema>;

export const transitions: Partial<Record<ParcelActionName, { from: ParcelState[]; to: ParcelState }>> = {
  confirm: { from: ["awaiting_confirmation"], to: "confirmed" },
  pack: { from: ["confirmed"], to: "packed" },
  ship: { from: ["packed"], to: "shipped" },
  deliver: { from: ["shipped"], to: "delivered" },
  cancel: { from: ["awaiting_confirmation", "confirmed", "packed"], to: "cancelled" },
  request_return: { from: ["delivered"], to: "return_requested" },
  approve_return: { from: ["return_requested"], to: "return_approved" },
  decline_return: { from: ["return_requested"], to: "return_declined" },
  receive_return: { from: ["return_approved"], to: "returned" }
};
export function canReturn(parcel: { fulfillmentState: ParcelState; deliveredAt: Date | null; returnWindowDays: number }, now = new Date()) {
  return parcel.fulfillmentState === "delivered" && parcel.returnWindowDays > 0 && parcel.deliveredAt !== null &&
    now.getTime() >= parcel.deliveredAt.getTime() &&
    now.getTime() <= parcel.deliveredAt.getTime() + parcel.returnWindowDays * 86_400_000;
}
export const canReview = (parcel: { fulfillmentState: ParcelState; deliveredAt: Date | null }) =>
  Boolean(parcel.deliveredAt) && ["delivered", "return_declined"].includes(parcel.fulfillmentState);
export const returnWindowDays = () => z.coerce.number().int().min(0).max(90).catch(7).parse(process.env.RISH_RETURN_WINDOW_DAYS ?? 7);

export interface CourierAdapter {
  // Integrations can obtain a label and tracking record before handoff; manual entry is the launch fallback.
  tracking(input: z.infer<typeof trackingSchema>): Promise<z.infer<typeof trackingSchema> & { adapter: string; labelUrl?: string }>;
}
export const manualCourier: CourierAdapter = {
  async tracking(input) { return { ...trackingSchema.parse(input), adapter: "manual" }; }
};

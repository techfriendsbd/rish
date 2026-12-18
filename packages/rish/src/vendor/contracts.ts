import { z } from "zod";
import type { BusinessProfile } from "@rish/db/vendor-schema";

export const documentKinds = ["tin", "tradeLicense", "vat"] as const;
export const documentKindSchema = z.enum(documentKinds);
export type DocumentKind = z.infer<typeof documentKindSchema>;
export const applicationStatuses = ["draft", "submitted", "corrections", "accepted", "declined"] as const;
export const statusSchema = z.enum(applicationStatuses);
export type ApplicationStatus = z.infer<typeof statusSchema>;

const text = (max: number) => z.string().trim().max(max);
export const draftSchema = z.object({
  businessName: text(160), vendorType: z.enum(["independent", "official"]),
  contactName: text(120), phone: text(40), address: text(500),
  payoutMethod: z.enum(["bank", "wallet"]), payoutProvider: text(120), payoutAccount: text(100)
}).strict();
export const blankProfile: BusinessProfile = {
  businessName: "", vendorType: "independent", contactName: "", phone: "", address: "",
  payoutMethod: "bank", payoutProvider: "", payoutAccount: ""
};
export const profileSchema = draftSchema.extend({
  businessName: text(160).min(1), contactName: text(120).min(1),
  phone: text(40).min(1), address: text(500).min(1),
  payoutProvider: text(120).min(1), payoutAccount: text(100).min(1)
});
export const shopSchema = z.object({
  name: text(160).min(1), description: text(1500), policies: text(2000), pickupAddress: text(500).min(1)
}).strict();
export const reviewSchema = z.object({
  action: z.enum(["note", "corrections", "accepted", "declined"]),
  reason: text(2000).min(1),
  submission: z.number().int().positive()
}).strict();
export type Review = z.infer<typeof reviewSchema>;
export const editable = (status: ApplicationStatus) => status === "draft" || status === "corrections";
export const maxDocumentBytes = 5 * 1024 * 1024;
export const maxLogoBytes = 1024 * 1024;
export type DocumentMetadata = { id: string; kind: DocumentKind; name: string; size: number; revision: number };
export type DocumentPolicy = Record<BusinessProfile["vendorType"], DocumentKind[]>;
export const defaultPolicy: DocumentPolicy = { independent: ["tin", "tradeLicense"], official: [...documentKinds] };
export function documentPolicy(): DocumentPolicy {
  const required = z.array(documentKindSchema).refine(values => new Set(values).size === values.length);
  const schema = z.object({ independent: required, official: required }).strict();
  const configured = process.env.RISH_VENDOR_DOCUMENT_POLICY;
  if (!configured) return defaultPolicy;
  return schema.parse(JSON.parse(configured));
}

export type VendorErrorCode = "unauthorized" | "forbidden" | "missing" | "invalid" | "conflict" | "document" | "tooLarge" | "unavailable";
export class VendorError extends Error {
  constructor(readonly code: VendorErrorCode, readonly fields?: string[]) { super(code); }
}

export function queueOptions(query: URLSearchParams) {
  const status = statusSchema.safeParse(query.get("status"));
  const page = Number(query.get("page") || 1);
  return {
    query: (query.get("q") || "").trim().slice(0, 160),
    status: status.success ? status.data : undefined,
    order: query.get("order") === "newest" ? "newest" as const : "oldest" as const,
    page: Number.isInteger(page) && page > 0 && page < 1000000 ? page : 1
  };
}

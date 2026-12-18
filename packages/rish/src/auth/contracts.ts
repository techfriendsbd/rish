import { z } from "zod";

// Checkout validates format only. Email sign-in additionally proves mailbox ownership.
export const checkoutEmailSchema = z.string().trim().max(254).pipe(z.email());
export const identityEmailSchema = checkoutEmailSchema.transform(email => email.toLowerCase());

export type IdentityScope = "customer" | "vendor" | "backoffice";
export type EmailScope = Exclude<IdentityScope, "backoffice">;

export type AppSession = {
  accountId: string;
  identityId: string;
  scope: IdentityScope;
  provider: "email" | "google";
  email: string | null;
  expiresAt: Date;
};

export type GuestSession = { id: string; expiresAt: Date };

export const identityCookies = {
  customer: "rish_customer_session",
  vendor: "rish_vendor_session",
  backoffice: "rish_backoffice_session",
  guest: "rish_guest_session",
  customerEmail: "rish_customer_email",
  vendorEmail: "rish_vendor_email",
  google: "rish_google_flow"
} as const;

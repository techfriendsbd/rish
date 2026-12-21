import { z } from "zod";
import { identityEmailSchema } from "../auth/contracts.ts";

export const superadminEmail = "superadming@rish.bd";
export const superadminOtpEmail = "info@banglacraft.org";
export const passwordCharacters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$#?&@";

export function validStaffPassword(password: string, superadmin: boolean) {
  return password.length === (superadmin ? 12 : 8) && !/[^A-Za-z0-9$#?&@]/.test(password) &&
    /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[$#?&@]/.test(password);
}
export const permissions = [
  "vendor.application.read", "vendor.document.read", "vendor.application.decide",
  "catalog.read", "catalog.moderate",
  "orders.read", "orders.support",
  "settings.read", "settings.manage",
  "finance.read", "finance.manage"
] as const;
export type StaffPermission = (typeof permissions)[number];
export type AccessRequirement = StaffPermission | "staff.manage";

export const permissionSchema = z.enum(permissions);
export const permissionListSchema = z.array(permissionSchema).max(permissions.length)
  .transform(values => permissions.filter(permission => values.includes(permission)));

export const provisionSchema = z.object({ email: identityEmailSchema, permissions: permissionListSchema }).strict();
export const staffChangeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("permissions"), permissions: permissionListSchema }).strict(),
  z.object({ action: z.literal("resend") }).strict(),
  z.object({ action: z.literal("disable") }).strict(),
  z.object({ action: z.literal("reinvite") }).strict()
]);
export type StaffChange = z.infer<typeof staffChangeSchema>;

export type StaffAccess = {
  accountId: string;
  email: string;
  superadmin: boolean;
  permissions: StaffPermission[];
};

export function allows(access: StaffAccess, requirement: AccessRequirement) {
  return access.superadmin || (requirement !== "staff.manage" && access.permissions.includes(requirement));
}

export type StaffView = {
  accountId: string;
  email: string;
  status: "invited" | "active" | "disabled";
  permissions: string[];
  createdAt: Date;
  activatedAt: Date | null;
  invitationExpiresAt: Date | null;
  invitationSentAt: Date | null;
};

export type StaffErrorCode = "unauthorized" | "forbidden" | "invalid" | "conflict" | "missing" |
  "expired" | "proof" | "unavailable" | "rateLimited";

export class StaffError extends Error {
  readonly code: StaffErrorCode;
  constructor(code: StaffErrorCode) {
    super(code);
    this.code = code;
  }
}

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { getDatabase } from "@rish/db";
import { staffAccounts, staffCredentials } from "@rish/db/backoffice-schema";
import { identityEmailSchema } from "../auth/contracts.ts";
import { deliverEmailNotice, emailDeliveryMode } from "../auth/email-delivery.ts";
import { opaqueToken, tokenHash, validOpaqueToken } from "../auth/tokens.ts";
import type { Locale } from "../i18n.ts";
import { recordStaffAudit } from "./audit.ts";
import { backofficeKey, backofficeOrigin } from "./config.ts";
import { StaffError, superadminEmail, superadminOtpEmail, validStaffPassword } from "./contracts.ts";
import { hashStaffPassword, verifyStaffPassword } from "./password.ts";
import { issueStaffSession } from "./session.ts";
import { accessSnapshot } from "./staff-store.ts";

const minute = 60_000;
const passwordWindow = 15 * minute;
const otpWindow = 60 * minute;
const otpLifetime = 10 * minute;
const maxAttempts = 5;
const maxSends = 5;
const opaque = z.string().length(43).refine(validOpaqueToken);
const password = z.string().min(1).max(12);

export const passwordAuthSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("activate"), invitation: opaque, password }).strict(),
  z.object({ action: z.literal("password"), email: identityEmailSchema, password }).strict(),
  z.object({ action: z.literal("otp"), email: identityEmailSchema, challenge: opaque, code: z.string().length(6).regex(/^\d{6}$/) }).strict()
]);

const clearOtp = { otpTokenHash: null, otpCodeHash: null, otpExpiresAt: null, otpAttempts: 0 };

function codeDigest(key: Uint8Array, challengeHash: string, code: string) {
  return createHmac("sha256", key).update("rish:backoffice:otp:").update(challengeHash).update(code).digest();
}

function configuration() {
  const key = backofficeKey();
  if (!key || !backofficeOrigin()) throw new StaffError("unavailable");
  return key;
}

export async function activateStaffPassword(invitation: string, password: string) {
  configuration();
  if (!validStaffPassword(password, false)) throw new StaffError("invalid");
  const hashed = tokenHash(invitation);
  await getDatabase().transaction(async tx => {
    const [before] = await tx.select().from(staffAccounts).where(and(
      eq(staffAccounts.invitationHash, hashed), eq(staffAccounts.status, "invited"),
      gt(staffAccounts.invitationExpiresAt, new Date())
    )).for("update");
    if (!before || before.email === superadminEmail) throw new StaffError("expired");
    const passwordHash = await hashStaffPassword(password);
    if (!before.invitationExpiresAt || before.invitationExpiresAt <= new Date()) throw new StaffError("expired");
    await tx.insert(staffCredentials).values({ accountId: before.accountId, passwordHash });
    const [active] = await tx.update(staffAccounts).set({
      status: "active", activatedAt: new Date(), invitationHash: null, invitationExpiresAt: null
    }).where(eq(staffAccounts.accountId, before.accountId)).returning();
    await recordStaffAudit(tx, active, {
      action: "staff.activated", targetType: "staff", targetId: active.accountId, targetLabel: active.email,
      before: accessSnapshot(before), after: accessSnapshot(active)
    });
  });
}

export async function requestStaffOtp(email: string, password: string, locale: Locale) {
  const key = configuration();
  const mode = emailDeliveryMode();
  if (!mode) throw new StaffError("unavailable");
  const result = await getDatabase().transaction(async tx => {
    const [staff] = await tx.select().from(staffAccounts).where(eq(staffAccounts.email, email)).for("update");
    if (!staff || staff.status !== "active") return { error: "proof" } as const;
    const [credential] = await tx.select().from(staffCredentials).where(eq(staffCredentials.accountId, staff.accountId)).for("update");
    if (!credential) return { error: "proof" } as const;
    const now = new Date();
    const passwordWindowActive = credential.passwordWindowAt && now.getTime() - credential.passwordWindowAt.getTime() < passwordWindow;
    const passwordWindowAt = passwordWindowActive ? credential.passwordWindowAt : now;
    const failures = passwordWindowActive ? credential.failedAttempts : 0;
    if (failures >= maxAttempts) return { error: "rateLimited" } as const;
    const matches = validStaffPassword(password, email === superadminEmail) && await verifyStaffPassword(password, credential.passwordHash);
    if (!matches) {
      await tx.update(staffCredentials).set({ failedAttempts: failures + 1, passwordWindowAt })
        .where(eq(staffCredentials.accountId, staff.accountId));
      return { error: failures + 1 >= maxAttempts ? "rateLimited" : "proof" } as const;
    }
    const otpWindowActive = credential.otpWindowAt && now.getTime() - credential.otpWindowAt.getTime() < otpWindow;
    const otpWindowAt = otpWindowActive ? credential.otpWindowAt : now;
    const sends = otpWindowActive ? credential.otpSendCount : 0;
    if (sends >= maxSends || (credential.otpSentAt && now.getTime() - credential.otpSentAt.getTime() < minute)) {
      return { error: "rateLimited" } as const;
    }
    const challenge = opaqueToken();
    const challengeHash = tokenHash(challenge);
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    await tx.update(staffCredentials).set({
      failedAttempts: 0, passwordWindowAt: null, otpTokenHash: challengeHash,
      otpCodeHash: codeDigest(key, challengeHash, code).toString("hex"),
      otpExpiresAt: new Date(now.getTime() + otpLifetime), otpAttempts: 0,
      otpSentAt: now, otpWindowAt, otpSendCount: sends + 1
    }).where(eq(staffCredentials.accountId, staff.accountId));
    return { accountId: staff.accountId, challenge, challengeHash, code } as const;
  });
  if ("error" in result) throw new StaffError(result.error!);
  const recipient = email === superadminEmail ? superadminOtpEmail : email;
  const notice = locale === "bn" ? {
    subject: "রিশ ব্যাকঅফিস যাচাইকরণ কোড",
    text: `আপনার রিশ ব্যাকঅফিস কোড: ${result.code}\nকোডটির মেয়াদ ১০ মিনিট। এটি কারও সঙ্গে শেয়ার করবেন না।`
  } : {
    subject: "Your Rish BackOffice verification code",
    text: `Your Rish BackOffice code is ${result.code}. It expires in 10 minutes. Keep this code private.`
  };
  if (!await deliverEmailNotice(mode, recipient, notice)) {
    await getDatabase().update(staffCredentials).set(clearOtp).where(and(
      eq(staffCredentials.accountId, result.accountId), eq(staffCredentials.otpTokenHash, result.challengeHash)
    ));
    throw new StaffError("unavailable");
  }
  return { challenge: result.challenge, developmentCode: mode === "development" ? result.code : undefined };
}

export async function completeStaffOtp(email: string, challenge: string, code: string) {
  const key = configuration();
  const challengeHash = tokenHash(challenge);
  const result = await getDatabase().transaction(async tx => {
    const [staff] = await tx.select().from(staffAccounts).where(eq(staffAccounts.email, email)).for("update");
    if (!staff || staff.status !== "active") return { error: "proof" } as const;
    const [credential] = await tx.select().from(staffCredentials).where(eq(staffCredentials.accountId, staff.accountId)).for("update");
    if (!credential || credential.otpTokenHash !== challengeHash || !credential.otpCodeHash || !credential.otpExpiresAt ||
        credential.otpExpiresAt <= new Date()) return { error: "expired" } as const;
    if (credential.otpAttempts >= maxAttempts) return { error: "rateLimited" } as const;
    if (!timingSafeEqual(codeDigest(key, challengeHash, code), Buffer.from(credential.otpCodeHash, "hex"))) {
      await tx.update(staffCredentials).set({ otpAttempts: credential.otpAttempts + 1 })
        .where(eq(staffCredentials.accountId, staff.accountId));
      return { error: credential.otpAttempts + 1 >= maxAttempts ? "rateLimited" : "proof" } as const;
    }
    await tx.update(staffCredentials).set({ ...clearOtp, otpSentAt: null }).where(eq(staffCredentials.accountId, staff.accountId));
    return { session: await issueStaffSession(tx, staff.accountId) } as const;
  });
  if ("error" in result) throw new StaffError(result.error!);
  return result.session;
}

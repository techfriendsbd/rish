import { z } from "zod";
import { getPreferences } from "../server-preferences";
import { clearAuthCookie, readAuthCookie, writeAuthCookie } from "./browser-session";
import { identityCookies, identityEmailSchema, type EmailScope } from "./contracts";
import { createEmailChallenge, getPendingChallenge, pendingEmailLifetime, retireEmailChallenge, verifyEmailChallenge } from "./email-challenge";
import { deliverEmailCode, emailDeliveryMode } from "./email-delivery";
import type { OnIdentityVerified } from "./identity-store";
import { signingKey } from "./tokens";

export { emailDeliveryMode };

export type EmailFlowState = {
  error?: "invalidEmail" | "invalidCode" | "expired" | "locked" | "rateLimited" | "delivery" | "unavailable";
  developmentCode?: string;
};

const cookieFor = { customer: identityCookies.customerEmail, vendor: identityCookies.vendorEmail };
const codeSchema = z.string().trim()
  .transform(value => value.replace(/[০-৯]/g, digit => String(digit.charCodeAt(0) - 0x09e6)))
  .pipe(z.string().regex(/^\d{6}$/));

export async function pendingEmail(scope: EmailScope) {
  return getPendingChallenge(scope, await readAuthCookie(cookieFor[scope]));
}

export async function sendEmailCode(scope: EmailScope, data: FormData): Promise<EmailFlowState> {
  const mode = emailDeliveryMode();
  const key = signingKey("email-code");
  if (!mode || !key) return { error: "unavailable" };

  const previous = await readAuthCookie(cookieFor[scope]);
  const value = data.get("email");
  const parsed = identityEmailSchema.safeParse(value ?? (await getPendingChallenge(scope, previous))?.email);
  if (!parsed.success) return { error: value === null ? "expired" : "invalidEmail" };

  const email = parsed.data;
  const challenge = await createEmailChallenge(scope, email, key);
  if (!challenge) return { error: "rateLimited" };
  const { locale } = await getPreferences();
  if (!await deliverEmailCode(mode, locale, scope, email, challenge.code)) {
    await retireEmailChallenge(scope, challenge.token);
    return { error: "delivery" };
  }

  await retireEmailChallenge(scope, previous);
  await writeAuthCookie(cookieFor[scope], challenge.token, new Date(Date.now() + pendingEmailLifetime));
  return { developmentCode: mode === "development" ? challenge.code : undefined };
}

export async function confirmEmailCode(scope: EmailScope, data: FormData, onVerified?: OnIdentityVerified): Promise<EmailFlowState | null> {
  const key = signingKey("email-code");
  if (!key) return { error: "unavailable" };
  const code = codeSchema.safeParse(data.get("code"));
  if (!code.success) return { error: "invalidCode" };
  const result = await verifyEmailChallenge(
    scope, await readAuthCookie(cookieFor[scope]), code.data, key, await readAuthCookie(identityCookies[scope]), onVerified
  );
  if (result.status !== "verified") return { error: result.status };
  await writeAuthCookie(identityCookies[scope], result.token, result.expiresAt);
  await clearAuthCookie(cookieFor[scope]);
  return null;
}

export async function changeVerificationEmail(scope: EmailScope) {
  await retireEmailChallenge(scope, await readAuthCookie(cookieFor[scope]));
  await clearAuthCookie(cookieFor[scope]);
}

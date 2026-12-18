import { cookies } from "next/headers";
import { getDatabase } from "@rish/db";
import { identityCookies, type IdentityScope } from "./contracts";
import { issueGuestToken, readGuestToken } from "./guest";
import { readIdentitySession, revokeIdentitySession } from "./identity-store";

type CookieName = (typeof identityCookies)[keyof typeof identityCookies];
const cookieName = (name: CookieName) => process.env.NODE_ENV === "production" ? `__Host-${name}` : name;

export async function readAuthCookie(name: CookieName) {
  return (await cookies()).get(cookieName(name))?.value;
}

export async function writeAuthCookie(name: CookieName, value: string, expires: Date) {
  (await cookies()).set(cookieName(name), value, {
    expires, path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax"
  });
}

export async function clearAuthCookie(name: CookieName) {
  await writeAuthCookie(name, "", new Date(0));
}

export async function getAppSession(scope: IdentityScope) {
  return readIdentitySession(scope, await readAuthCookie(identityCookies[scope]));
}

export async function getVerifiedVendorSession() {
  const session = await getAppSession("vendor");
  return session?.provider === "email" && session.email ? { ...session, email: session.email } : null;
}

export async function signOutApp(scope: IdentityScope) {
  const token = await readAuthCookie(identityCookies[scope]);
  if (token) await revokeIdentitySession(getDatabase(), scope, token);
  await clearAuthCookie(identityCookies[scope]);
}

export async function getGuestSession() {
  return readGuestToken(await readAuthCookie(identityCookies.guest));
}

// Call from a Storefront mutation when a guest first needs a cart. Reuse the existing ID until expiry.
export async function ensureGuestSession() {
  const existing = await getGuestSession();
  if (existing) return existing;
  const created = await issueGuestToken();
  if (!created) return null;
  await writeAuthCookie(identityCookies.guest, created.token, created.session.expiresAt);
  return created.session;
}

export function sessionResponse(session: Awaited<ReturnType<typeof getAppSession>>) {
  return Response.json({ session: session && { accountId: session.accountId, scope: session.scope } }, {
    headers: { "Cache-Control": "no-store" }
  });
}

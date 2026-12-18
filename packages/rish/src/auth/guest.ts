import { randomUUID } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { GuestSession } from "./contracts";
import { signingKey } from "./tokens";

const issuer = "rish";
const audience = "storefront:guest-cart";
const lifetime = 30 * 24 * 60 * 60;
const guestClaims = z.object({ sub: z.uuid(), exp: z.number().int() });

export async function readGuestToken(token?: string): Promise<GuestSession | null> {
  const key = signingKey("guest-session");
  if (!token || !key) return null;
  try {
    const { payload } = await jwtVerify(token, key, { issuer, audience, algorithms: ["HS256"] });
    const { sub, exp } = guestClaims.parse(payload);
    return { id: sub, expiresAt: new Date(exp * 1000) };
  } catch {
    return null;
  }
}

export async function issueGuestToken() {
  const key = signingKey("guest-session");
  if (!key) return null;
  const id = randomUUID();
  const expires = Math.floor(Date.now() / 1000) + lifetime;
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer).setAudience(audience).setSubject(id).setExpirationTime(expires).sign(key);
  return { token, session: { id, expiresAt: new Date(expires * 1000) } };
}

import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { backofficeKey } from "./config.ts";
import { StaffError } from "./contracts.ts";

export const staffTokenLifetime = 15 * 60;
const issuer = "rish-auth";
const audience = "rish-backoffice-api";
const tokenType = "at+jwt";
const claims = z.object({ iss: z.literal(issuer), aud: z.literal(audience), sub: z.uuid(), jti: z.uuid(), scope: z.literal("backoffice"), exp: z.number(), iat: z.number() });

export async function signStaffToken(accountId: string, sessionId: string, expiresAt: Date) {
  const key = backofficeKey();
  if (!key) throw new StaffError("unavailable");
  return new SignJWT({ scope: "backoffice" }).setProtectedHeader({ alg: "HS256", typ: tokenType })
    .setIssuer(issuer).setAudience(audience).setSubject(accountId).setJti(sessionId)
    .setIssuedAt().setExpirationTime(Math.floor(expiresAt.getTime() / 1000)).sign(key);
}

export async function verifyStaffToken(token?: string) {
  const key = backofficeKey();
  if (!key || !token || token.length > 2048) return null;
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"], issuer, audience, typ: tokenType,
      requiredClaims: ["sub", "jti", "scope", "iat", "exp"], maxTokenAge: staffTokenLifetime
    });
    const parsed = claims.safeParse(payload);
    return parsed.success && parsed.data.exp > parsed.data.iat &&
      parsed.data.exp - parsed.data.iat <= staffTokenLifetime ? parsed.data : null;
  } catch {
    return null;
  }
}

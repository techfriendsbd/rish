import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { identityEmailSchema } from "./contracts";

const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const googleClaims = z.object({
  sub: z.string().regex(/^[\x21-\x7e]{1,255}$/),
  nonce: z.string(),
  azp: z.string().optional(),
  aud: z.union([z.string(), z.array(z.string())]),
  email: z.string().optional(),
  email_verified: z.boolean().optional()
});

export async function verifyGoogleIdToken(token: string, audience: string, nonce: string, key: JWTVerifyGetKey = jwks) {
  const { payload } = await jwtVerify(token, key, {
    audience,
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    algorithms: ["RS256"],
    requiredClaims: ["sub", "aud", "exp", "iat", "nonce"],
    maxTokenAge: "10 min",
    clockTolerance: "30 sec"
  });
  const claims = googleClaims.parse(payload);
  if (claims.nonce !== nonce ||
      (claims.azp !== undefined && claims.azp !== audience) ||
      (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== audience)) {
    throw new Error("Google identity proof could not be verified.");
  }
  const email = claims.email_verified ? identityEmailSchema.safeParse(claims.email).data : undefined;
  return { subject: claims.sub, email: email ?? null };
}

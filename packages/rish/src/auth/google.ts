import { z } from "zod";
import { getDatabase } from "@rish/db";
import { getPreferences } from "../server-preferences";
import { clearAuthCookie, readAuthCookie, writeAuthCookie } from "./browser-session";
import { identityCookies } from "./contracts";
import { verifyGoogleIdToken } from "./google-identity";
import { issueIdentitySession, type OnIdentityVerified } from "./identity-store";
import { opaqueToken, tokenHash, validOpaqueToken } from "./tokens";

const callbackPath = "/api/auth/google/callback";
const flowLifetime = 10 * 60 * 1000;
function googleConfig() {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  const origin = process.env.RISH_AUTH_ORIGIN;
  if (!id || !secret || !origin) return null;
  try {
    const url = new URL(origin);
    const loopback = process.env.NODE_ENV === "development" && url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.origin !== origin || (url.protocol !== "https:" && !loopback)) return null;
    return { id, secret, redirectUri: origin + callbackPath };
  } catch {
    return null;
  }
}

export const googleEnabled = () => googleConfig() !== null;

export async function beginGoogleSignIn() {
  const config = googleConfig();
  if (!config) return null;
  const state = opaqueToken();
  const nonce = opaqueToken();
  const verifier = opaqueToken();
  await writeAuthCookie(identityCookies.google, [state, nonce, verifier].join("."), new Date(Date.now() + flowLifetime));
  const { locale } = await getPreferences();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.id, redirect_uri: config.redirectUri, response_type: "code", scope: "openid email",
    state, nonce, code_challenge: Buffer.from(tokenHash(verifier), "hex").toString("base64url"),
    code_challenge_method: "S256", prompt: "select_account", hl: locale
  }).toString();
  return url.toString();
}

async function exchangeGoogleCode(config: NonNullable<ReturnType<typeof googleConfig>>, code: string, verifier: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.id, client_secret: config.secret, redirect_uri: config.redirectUri,
      code, code_verifier: verifier, grant_type: "authorization_code"
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) throw new Error("Google authorization could not be verified.");
  return z.object({ id_token: z.string() }).parse(await response.json()).id_token;
}

export async function completeGoogleSignIn(params: URLSearchParams, onVerified?: OnIdentityVerified) {
  const config = googleConfig();
  const flow = await readAuthCookie(identityCookies.google);
  const [state, nonce, verifier] = flow?.split(".") ?? [];
  if (!config || !validOpaqueToken(state) || !validOpaqueToken(nonce) || !validOpaqueToken(verifier) ||
      params.getAll("state").length !== 1 || params.get("state") !== state) return "googleFailure";

  await clearAuthCookie(identityCookies.google);
  if (params.get("error") === "access_denied") return "googleCancelled";
  const code = params.get("code");
  if (params.has("error") || params.getAll("code").length !== 1 || !code) return "googleFailure";

  let identity: Awaited<ReturnType<typeof verifyGoogleIdToken>>;
  try {
    const token = await exchangeGoogleCode(config, code, verifier);
    identity = await verifyGoogleIdToken(token, config.id, nonce);
  } catch {
    return "googleFailure";
  }
  const previous = await readAuthCookie(identityCookies.customer);
  const session = await getDatabase().transaction(async tx => {
    const result = await issueIdentitySession(tx, { scope: "customer", provider: "google", ...identity }, previous);
    await onVerified?.(tx, result.accountId);
    return result;
  });
  await writeAuthCookie(identityCookies.customer, session.token, session.expiresAt);
  return null;
}

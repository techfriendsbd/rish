import { createHash, createHmac, randomBytes } from "node:crypto";

export const opaqueToken = () => randomBytes(32).toString("base64url");
export const validOpaqueToken = (value: string | undefined): value is string => /^[A-Za-z0-9_-]{43}$/.test(value ?? "");
export const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");

export function signingKey(purpose: "email-code" | "guest-session") {
  const secret = process.env.RISH_AUTH_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) return null;
  return createHmac("sha256", secret).update(`rish:${purpose}`).digest();
}

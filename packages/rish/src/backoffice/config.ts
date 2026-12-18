import { randomUUID } from "node:crypto";

export function backofficeKey() {
  const secret = process.env.RISH_BACKOFFICE_SECRET;
  return secret && Buffer.byteLength(secret) >= 32 ? new TextEncoder().encode(secret) : null;
}

export function backofficeOrigin() {
  const configured = process.env.RISH_BACKOFFICE_ORIGIN || process.env.RISH_AUTH_ORIGIN;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    // Loopback also supports an isolated local release image.
    const loopback = url.protocol === "http:" && url.hostname === "localhost";
    if (url.origin === configured && (url.protocol === "https:" || loopback)) return url;
  } catch {
    // Invalid configuration fails closed.
  }
  return null;
}

// Each invitation navigates to a distinct document, even if a prior link is open.
// The secret stays in the fragment and never reaches proxy request logs.
export function activationLink(origin: URL, token: string) {
  return `${origin.origin}/backoffice/activate?invitation=${randomUUID()}#${token}`;
}

import { clearAuthCookie, readAuthCookie, writeAuthCookie } from "../auth/browser-session.ts";
import { identityCookies } from "../auth/contracts.ts";
import { backofficeOrigin } from "./config.ts";
import { StaffError, type AccessRequirement } from "./contracts.ts";
import { readStaffPrincipal, requireStaff, revokeStaffSession } from "./session.ts";

export async function staffToken(request?: Request) {
  const authorization = request?.headers.get("authorization");
  if (authorization !== null && authorization !== undefined) return /^Bearer ([^ ]+)$/i.exec(authorization)?.[1];
  return readAuthCookie(identityCookies.backoffice);
}

export async function getBackofficeSession() {
  return readStaffPrincipal(await staffToken());
}

export async function requireBackoffice(request: Request, requirement?: AccessRequirement) {
  return requireStaff(await staffToken(request), requirement);
}

export async function setBackofficeSession(session: { token: string; expiresAt: Date }) {
  await revokeStaffSession(await staffToken());
  await writeAuthCookie(identityCookies.backoffice, session.token, session.expiresAt);
}

export async function signOutBackoffice(request: Request) {
  await revokeStaffSession(await staffToken(request));
  await clearAuthCookie(identityCookies.backoffice);
}

export function staffJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const errorStatuses = {
  unauthorized: 401, forbidden: 403, invalid: 400, conflict: 409, missing: 404,
  expired: 410, proof: 401, unavailable: 503, rateLimited: 429
};

export async function staffEndpoint(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof StaffError) return staffJson({ error: error.code }, errorStatuses[error.code]);
    console.error("BackOffice request failed.");
    return staffJson({ error: "unavailable" }, 503);
  }
}

// Cookie-authenticated writes and sign-in operations require the configured browser origin.
// Explicit bearer clients without cookies may send non-browser requests.
export function checkStaffMutation(request: Request, bearerAllowed = false) {
  const origin = request.headers.get("origin");
  if (origin === backofficeOrigin()?.origin) return;
  if (bearerAllowed && !origin && /^Bearer [^ ]+$/i.test(request.headers.get("authorization") ?? "")) return;
  throw new StaffError("forbidden");
}

export async function staffRequestBody(request: Request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) throw new StaffError("invalid");
  const body = await request.text();
  if (body.length > 65536) throw new StaffError("invalid");
  try { return JSON.parse(body) as unknown; }
  catch { throw new StaffError("invalid"); }
}

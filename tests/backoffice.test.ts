import { createHmac, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allows, provisionSchema, type StaffAccess } from "../packages/rish/src/backoffice/contracts";
import { signStaffToken, staffTokenLifetime, verifyStaffToken } from "../packages/rish/src/backoffice/jwt";

const secret = "backoffice-unit-test-key-only-at-least-32-bytes";
const accountId = randomUUID();
const sessionId = randomUUID();
const now = () => Math.floor(Date.now() / 1000);

function signedToken(overrides: Record<string, unknown> = {}, header: Record<string, string> = {}, key = secret) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "HS256", typ: "at+jwt", ...header })}.${encode({
    iss: "rish-auth", aud: "rish-backoffice-api", scope: "backoffice", sub: accountId, jti: sessionId,
    iat: now(), exp: now() + staffTokenLifetime, ...overrides
  })}`;
  return unsigned + "." + createHmac("sha256", key).update(unsigned).digest("base64url");
}

afterEach(() => vi.unstubAllEnvs());

describe("BackOffice JWT contract", () => {
  it("issues a short-lived JWT for a single BackOffice account and session", async () => {
    vi.stubEnv("RISH_BACKOFFICE_SECRET", secret);
    const token = await signStaffToken(accountId, sessionId, new Date((now() + staffTokenLifetime) * 1000));
    expect(await verifyStaffToken(token)).toMatchObject({ sub: accountId, jti: sessionId, scope: "backoffice" });
  });

  it.each([
    { iss: "other-issuer" }, { aud: "rish-storefront-api" }, { aud: ["rish-backoffice-api", "rish-storefront-api"] }, { scope: "vendor" },
    { exp: 1 }, { iat: 1, exp: now() + 60 }, { exp: now() + 3600 }, { jti: null }, { sub: "unknown" }
  ])("rejects invalid claims %j", async override => {
    vi.stubEnv("RISH_BACKOFFICE_SECRET", secret);
    expect(await verifyStaffToken(signedToken(override))).toBeNull();
  });

  it("rejects an incorrect token type, algorithm, key or missing configuration", async () => {
    vi.stubEnv("RISH_BACKOFFICE_SECRET", secret);
    for (const token of [signedToken({}, { typ: "JWT" }), signedToken({}, { alg: "none" }), signedToken({}, {}, "another-key")]) {
      expect(await verifyStaffToken(token)).toBeNull();
    }
    vi.stubEnv("RISH_BACKOFFICE_SECRET", "");
    expect(await verifyStaffToken(signedToken())).toBeNull();
  });
});

describe("staff permissions", () => {
  const staff: StaffAccess = { accountId, email: "reviewer@example.test", superadmin: false, permissions: ["vendor.application.read"] };
  it("grants the individual action and restricts permission and account management", () => {
    expect(allows(staff, "vendor.application.read")).toBe(true);
    expect(allows(staff, "vendor.document.read")).toBe(false);
    expect(allows(staff, "vendor.application.decide")).toBe(false);
    expect(allows(staff, "staff.manage")).toBe(false);
    expect(allows({ ...staff, superadmin: true }, "staff.manage")).toBe(true);
  });

  it("normalizes provisioned addresses and validates permission names", () => {
    expect(provisionSchema.parse({ email: " STAFF@Example.test ", permissions: ["orders.read", "orders.read"] }))
      .toEqual({ email: "staff@example.test", permissions: ["orders.read"] });
    expect(provisionSchema.safeParse({ email: staff.email, permissions: ["staff.manage"] }).success).toBe(false);
    expect(provisionSchema.safeParse({ email: staff.email, permissions: [], superadmin: true }).success).toBe(false);
  });
});

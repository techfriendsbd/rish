import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkoutEmailSchema, identityEmailSchema } from "../packages/rish/src/auth/contracts";
import { verificationNotice } from "../packages/rish/src/auth/email-copy";
import { issueGuestToken, readGuestToken } from "../packages/rish/src/auth/guest";
import { verifyGoogleIdToken } from "../packages/rish/src/auth/google-identity";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const audience = "rish-test.apps.googleusercontent.com";
const nonce = "test-nonce";
const now = () => Math.floor(Date.now() / 1000);

function mockGoogleToken(overrides: Record<string, unknown> = {}) {
  const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = {
    iss: "https://accounts.google.com", sub: "google-stable-id", aud: audience, nonce,
    exp: now() + 3600, iat: now(), email: "Shopper@Example.test", email_verified: true, ...overrides
  };
  const unsigned = `${encoded({ alg: "RS256" })}.${encoded(claims)}`;
  return `${unsigned}.${sign("sha256", Buffer.from(unsigned), privateKey).toString("base64url")}`;
}

const verifyMock = (token: string) => verifyGoogleIdToken(token, audience, nonce, async () => publicKey);

afterEach(() => vi.unstubAllEnvs());

describe("identity contracts", () => {
  it("uses email format for guest checkout and normalizes email credentials separately", () => {
    expect(checkoutEmailSchema.parse(" Shopper+cart@Example.test ")).toBe("Shopper+cart@Example.test");
    expect(identityEmailSchema.parse(" Shopper+cart@Example.test ")).toBe("shopper+cart@example.test");
    for (const input of ["", "01800112233", "person@localhost", "person@example.test\ncc: other@example.test", null]) {
      expect(checkoutEmailSchema.safeParse(input).success).toBe(false);
    }
  });

  it("localizes customer and vendor verification notices", () => {
    expect(verificationNotice("en", "customer", "000123").text).toContain("000123");
    const notice = verificationNotice("bn", "vendor", "000123");
    expect(notice.subject).toContain("ভেন্ডর");
    expect(notice.text).toContain("১০ মিনিট");
    expect(notice.text).toContain("000123");
  });

  it("verifies an authentic guest token and rejects tampering and expiry", async () => {
    vi.stubEnv("RISH_AUTH_SECRET", "");
    expect(await issueGuestToken()).toBe(null);
    vi.stubEnv("RISH_AUTH_SECRET", "guest-integration-fixture-at-least-32-bytes");
    const issued = await issueGuestToken();
    expect(issued).not.toBe(null);
    const { token, session } = issued!;
    expect(await readGuestToken(token)).toEqual(session);
    const [header, claims, signature] = token.split(".");
    expect(await readGuestToken(`${header}.${claims}.A${signature}`)).toBe(null);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(session.expiresAt);
      expect(await readGuestToken(token)).toBe(null);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("mock Google ID tokens", () => {
  it("uses the stable subject and only retains a verified email as contact metadata", async () => {
    await expect(verifyMock(mockGoogleToken())).resolves.toEqual({
      subject: "google-stable-id", email: "shopper@example.test"
    });
    await expect(verifyMock(mockGoogleToken({ email_verified: false }))).resolves.toEqual({
      subject: "google-stable-id", email: null
    });
  });

  it.each([
    { aud: "wrong-client" },
    { aud: [audience, "unrelated-client"] },
    { azp: "wrong-client" },
    { exp: 1 },
    { iat: 1 },
    { iss: "https://example.test" },
    { nonce: "unrelated-nonce" },
    { sub: "" }
  ])("rejects invalid claims %j", async claims => {
    await expect(verifyMock(mockGoogleToken(claims))).rejects.toThrow();
  });

  it("rejects tokens signed by a different key", async () => {
    const { publicKey: wrongKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    await expect(verifyGoogleIdToken(mockGoogleToken(), audience, nonce, async () => wrongKey)).rejects.toThrow();
  });
});

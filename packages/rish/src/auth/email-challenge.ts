import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { emailChallenges } from "@rish/db/identity-schema";
import type { EmailScope } from "./contracts";
import { issueIdentitySession, type OnIdentityVerified, type IdentityTransaction } from "./identity-store";
import { opaqueToken, signingKey, tokenHash, validOpaqueToken } from "./tokens";

const lifetime = 10 * 60 * 1000;
export const pendingEmailLifetime = 60 * 60 * 1000;
const cooldown = 60 * 1000;
const sendLimit = 5;
const totalSendLimit = 300;
const attemptLimit = 5;
type Key = NonNullable<ReturnType<typeof signingKey>>;

function digestCode(key: Key, challengeHash: string, code: string) {
  return createHmac("sha256", key).update(challengeHash).update(code).digest();
}

export async function createEmailChallenge(scope: EmailScope, email: string, key: Key) {
  return getDatabase().transaction(async tx => {
    // This lock serializes the shared provider quota across the two apps.
    await tx.execute(sql`select pg_advisory_xact_lock(921702, 0)`);
    const now = Date.now();
    await tx.delete(emailChallenges).where(lt(emailChallenges.createdAt, new Date(now - 24 * pendingEmailLifetime)));
    const recent = gte(emailChallenges.createdAt, new Date(now - pendingEmailLifetime));
    const [address] = await tx.select({
      sends: count(),
      latest: sql<Date | null>`max(${emailChallenges.createdAt})`.mapWith(emailChallenges.createdAt)
    }).from(emailChallenges).where(and(recent, eq(emailChallenges.email, email)));
    if (address.sends >= sendLimit || (address.latest && address.latest.getTime() > now - cooldown)) return null;
    const [all] = await tx.select({ sends: count() }).from(emailChallenges).where(recent);
    if (all.sends >= totalSendLimit) return null;

    const token = opaqueToken();
    const hashed = tokenHash(token);
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    await tx.insert(emailChallenges).values({
      tokenHash: hashed, scope, email, codeHash: digestCode(key, hashed, code).toString("hex"),
      createdAt: new Date(now), expiresAt: new Date(now + lifetime)
    });
    return { token, code };
  });
}

export async function getPendingChallenge(scope: EmailScope, token?: string) {
  if (!validOpaqueToken(token)) return null;
  const [row] = await getDatabase().select({ email: emailChallenges.email, expiresAt: emailChallenges.expiresAt })
    .from(emailChallenges).where(and(
      eq(emailChallenges.tokenHash, tokenHash(token)), eq(emailChallenges.scope, scope)
    ));
  return row ?? null;
}

export async function retireEmailChallenge(scope: EmailScope, token?: string) {
  if (!validOpaqueToken(token)) return;
  await getDatabase().update(emailChallenges).set({ consumedAt: new Date() }).where(and(
    eq(emailChallenges.tokenHash, tokenHash(token)), eq(emailChallenges.scope, scope)
  ));
}

export async function consumeEmailChallenge<T>(scope: EmailScope, token: string | undefined, code: string, key: Key,
  onVerified: (tx: IdentityTransaction, email: string) => Promise<T>) {
  if (!validOpaqueToken(token)) return { status: "expired" } as const;
  const hashed = tokenHash(token);
  return getDatabase().transaction(async tx => {
    const [row] = await tx.select().from(emailChallenges).where(and(
      eq(emailChallenges.tokenHash, hashed), eq(emailChallenges.scope, scope)
    )).for("update");
    const now = new Date();
    if (!row || row.expiresAt <= now || row.consumedAt) return { status: "expired" } as const;
    if (row.attempts >= attemptLimit) return { status: "locked" } as const;
    if (!timingSafeEqual(digestCode(key, hashed, code), Buffer.from(row.codeHash, "hex"))) {
      await tx.update(emailChallenges).set({ attempts: row.attempts + 1 }).where(eq(emailChallenges.tokenHash, hashed));
      return { status: row.attempts + 1 >= attemptLimit ? "locked" : "invalidCode" } as const;
    }

    await tx.update(emailChallenges).set({ consumedAt: now }).where(eq(emailChallenges.tokenHash, hashed));
    const result = await onVerified(tx, row.email);
    return { status: "verified", result } as const;
  });
}

export async function verifyEmailChallenge(scope: EmailScope, token: string | undefined, code: string, key: Key, sessionToken?: string, onVerified?: OnIdentityVerified) {
  const verification = await consumeEmailChallenge(scope, token, code, key, async (tx, email) => {
    const session = await issueIdentitySession(tx, { scope, provider: "email", subject: email, email }, sessionToken);
    await onVerified?.(tx, session.accountId);
    return session;
  });
  return verification.status === "verified" ? { status: "verified" as const, ...verification.result } : verification;
}

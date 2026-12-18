import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { accounts, identities, sessions } from "@rish/db/identity-schema";
import type { AppSession, IdentityScope } from "./contracts";
import { opaqueToken, tokenHash, validOpaqueToken } from "./tokens";

type Database = ReturnType<typeof getDatabase>;
export type IdentityTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
export type OnIdentityVerified = (tx: IdentityTransaction, accountId: string) => Promise<void>;
type Credential = Pick<typeof identities.$inferInsert, "scope" | "provider" | "subject" | "email">;

// Call in the same transaction as successful proof consumption. Serialize first sign-ins for a credential.
export async function issueIdentitySession(tx: IdentityTransaction, credential: Credential, previousToken?: string) {
  const { scope, provider, subject, email } = credential;
  await tx.execute(sql`select pg_advisory_xact_lock(921701, hashtext(${JSON.stringify([scope, provider, subject])}))`);
  const [existing] = await tx.select().from(identities).where(and(
    eq(identities.scope, scope), eq(identities.provider, provider), eq(identities.subject, subject)
  ));

  let identityId = existing?.id;
  let accountId = existing?.accountId;
  if (!identityId || !accountId) {
    const [account] = await tx.insert(accounts).values({ scope }).returning({ id: accounts.id });
    const [identity] = await tx.insert(identities).values({
      scope, provider, subject, accountId: account.id, email
    }).returning({ id: identities.id });
    identityId = identity.id;
    accountId = account.id;
  } else if (email && email !== existing.email) {
    await tx.update(identities).set({ email }).where(eq(identities.id, identityId));
  }

  if (validOpaqueToken(previousToken)) await revokeIdentitySession(tx, scope, previousToken);
  const now = Date.now();
  await tx.delete(sessions).where(sql`${sessions.tokenHash} in (
    ${tx.select({ token: sessions.tokenHash }).from(sessions)
      .where(lt(sessions.expiresAt, new Date(now))).limit(100).for("update", { skipLocked: true })}
  )`);
  const token = opaqueToken();
  const expiresAt = new Date(now + sessionLifetime);
  await tx.insert(sessions).values({ tokenHash: tokenHash(token), identityId, expiresAt });
  return { token, expiresAt, accountId };
}

export async function readIdentitySession(scope: IdentityScope, token: string | undefined): Promise<AppSession | null> {
  if (!validOpaqueToken(token)) return null;
  const [session] = await getDatabase().select({
    accountId: identities.accountId,
    identityId: identities.id,
    scope: identities.scope,
    provider: identities.provider,
    email: identities.email,
    expiresAt: sessions.expiresAt
  }).from(sessions).innerJoin(identities, eq(sessions.identityId, identities.id)).where(and(
    eq(identities.scope, scope), eq(sessions.tokenHash, tokenHash(token)), gt(sessions.expiresAt, new Date())
  ));
  return session ?? null;
}

export async function revokeIdentitySession(db: Database | IdentityTransaction, scope: IdentityScope, token: string | undefined) {
  if (!validOpaqueToken(token)) return;
  await db.delete(sessions).where(and(
    eq(sessions.tokenHash, tokenHash(token)),
    sql`${sessions.identityId} in (select ${identities.id} from ${identities} where ${identities.scope} = ${scope})`
  ));
}

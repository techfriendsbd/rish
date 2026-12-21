import { and, eq, gt, lt } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { staffAccounts, staffCredentials, staffSessions } from "@rish/db/backoffice-schema";
import type { IdentityTransaction } from "../auth/identity-store.ts";
import { allows, permissions, permissionSchema, StaffError, superadminEmail, type AccessRequirement, type StaffAccess } from "./contracts.ts";
import { signStaffToken, staffTokenLifetime, verifyStaffToken } from "./jwt.ts";

type Database = ReturnType<typeof getDatabase>;
export type StaffPrincipal = StaffAccess & { sessionId: string; expiresAt: Date };

export async function issueStaffSession(tx: IdentityTransaction, accountId: string) {
  const expiresAt = new Date(Math.floor(Date.now() / 1000 + staffTokenLifetime) * 1000);
  await tx.delete(staffSessions).where(lt(staffSessions.expiresAt, new Date()));
  const [session] = await tx.insert(staffSessions).values({ accountId, expiresAt }).returning({ id: staffSessions.id });
  return { token: await signStaffToken(accountId, session.id, expiresAt), expiresAt };
}

export async function readStaffPrincipal(token: string | undefined, db?: Database | IdentityTransaction, lock = false): Promise<StaffPrincipal | null> {
  const claims = await verifyStaffToken(token);
  if (!claims) return null;
  db ??= getDatabase();
  // Lock the account before its session, matching disable and recovery.
  if (lock) await db.select({ id: staffAccounts.accountId }).from(staffAccounts)
    .where(eq(staffAccounts.accountId, claims.sub)).for("update");
  const query = db.select({
    accountId: staffAccounts.accountId, email: staffAccounts.email, permissions: staffAccounts.permissions,
    status: staffAccounts.status, sessionId: staffSessions.id, expiresAt: staffSessions.expiresAt
  }).from(staffAccounts).innerJoin(staffCredentials, eq(staffAccounts.accountId, staffCredentials.accountId))
    .innerJoin(staffSessions, eq(staffSessions.accountId, staffAccounts.accountId)).where(and(
    eq(staffAccounts.accountId, claims.sub), eq(staffSessions.id, claims.jti),
    eq(staffAccounts.status, "active"), gt(staffSessions.expiresAt, new Date())
  ));
  const [row] = lock ? await query.for("update") : await query;
  if (!row || row.expiresAt.getTime() !== claims.exp * 1000) return null;
  const superadmin = row.email === superadminEmail;
  return {
    accountId: row.accountId, email: row.email, sessionId: row.sessionId, expiresAt: row.expiresAt, superadmin,
    permissions: superadmin ? [...permissions] : row.permissions.filter(permission => permissionSchema.safeParse(permission).success) as StaffAccess["permissions"]
  };
}

// Use a transaction and lock=true for writes so disable/grant changes cannot race the action.
export async function requireStaff(token: string | undefined, requirement?: AccessRequirement, tx?: IdentityTransaction) {
  const principal = await readStaffPrincipal(token, tx, Boolean(tx));
  if (!principal) throw new StaffError("unauthorized");
  if (requirement && !allows(principal, requirement)) throw new StaffError("forbidden");
  return principal;
}

export async function revokeStaffSession(token?: string) {
  const claims = await verifyStaffToken(token);
  if (claims) await getDatabase().delete(staffSessions).where(and(
    eq(staffSessions.id, claims.jti), eq(staffSessions.accountId, claims.sub)
  ));
}

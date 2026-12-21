import { and, desc, eq, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { accounts } from "@rish/db/identity-schema";
import { staffAccounts, staffAudit, staffCredentials, staffPasskeys, staffSessions } from "@rish/db/backoffice-schema";
import { opaqueToken, tokenHash } from "../auth/tokens.ts";
import type { IdentityTransaction } from "../auth/identity-store.ts";
import { recordStaffAudit } from "./audit.ts";
import { StaffError, superadminEmail, type StaffChange, type StaffPermission, type StaffView } from "./contracts.ts";
import { requireStaff } from "./session.ts";
import { generateSuperadminPassword, hashStaffPassword } from "./password.ts";

type StaffRow = typeof staffAccounts.$inferSelect;
export const staffColumns = {
  accountId: staffAccounts.accountId, email: staffAccounts.email, status: staffAccounts.status,
  permissions: staffAccounts.permissions, createdAt: staffAccounts.createdAt, activatedAt: staffAccounts.activatedAt,
  invitationExpiresAt: staffAccounts.invitationExpiresAt, invitationSentAt: staffAccounts.invitationSentAt
};

export function staffView(row: StaffRow): StaffView {
  const { accountId, email, status, permissions, createdAt, activatedAt, invitationExpiresAt, invitationSentAt } = row;
  return { accountId, email, status, permissions, createdAt, activatedAt, invitationExpiresAt, invitationSentAt };
}

// This allowlist deliberately excludes invitation hashes, credentials and session tokens.
export function accessSnapshot(row: StaffRow) {
  return { status: row.status, superadmin: row.email === superadminEmail, permissions: row.permissions, invitationExpiresAt: row.invitationExpiresAt?.toISOString() ?? null };
}

function newInvitation() {
  const token = opaqueToken();
  const now = new Date();
  return {
    token,
    fields: {
      invitationHash: tokenHash(token), invitationIssuedAt: now,
      invitationExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000), invitationSentAt: null
    }
  };
}

async function insertStaff(tx: IdentityTransaction, email: string, permissions: StaffPermission[]) {
  const { token, fields } = newInvitation();
  const [account] = await tx.insert(accounts).values({ scope: "backoffice" }).returning({ id: accounts.id });
  const [row] = await tx.insert(staffAccounts).values({ accountId: account.id, email, permissions, ...fields })
    .onConflictDoNothing({ target: staffAccounts.email }).returning();
  if (!row) throw new StaffError("conflict");
  return { row, token };
}

async function invalidateAccess(tx: IdentityTransaction, id: string) {
  await tx.delete(staffSessions).where(eq(staffSessions.accountId, id));
  await tx.delete(staffPasskeys).where(eq(staffPasskeys.accountId, id));
  await tx.delete(staffCredentials).where(eq(staffCredentials.accountId, id));
}

export async function createStaff(token: string | undefined, email: string, permissions: StaffPermission[]) {
  return getDatabase().transaction(async tx => {
    const actor = await requireStaff(token, "staff.manage", tx);
    if (email === superadminEmail) throw new StaffError("conflict");
    const result = await insertStaff(tx, email, permissions);
    await recordStaffAudit(tx, actor, {
      action: "staff.created", targetType: "staff", targetId: result.row.accountId,
      targetLabel: email, after: accessSnapshot(result.row)
    });
    return result;
  });
}

export async function changeStaff(token: string | undefined, id: string, change: StaffChange) {
  return getDatabase().transaction(async tx => {
    const actor = await requireStaff(token, "staff.manage", tx);
    const [before] = await tx.select().from(staffAccounts).where(eq(staffAccounts.accountId, id)).for("update");
    if (!before) throw new StaffError("missing");
    if (before.email === superadminEmail) throw new StaffError("forbidden");

    let patch: Partial<typeof staffAccounts.$inferInsert>;
    let invitation: ReturnType<typeof newInvitation> | undefined;
    switch (change.action) {
      case "permissions":
        if (JSON.stringify(before.permissions) === JSON.stringify(change.permissions)) return { row: before };
        patch = { permissions: change.permissions };
        break;
      case "disable":
        if (before.status === "disabled") return { row: before };
        await invalidateAccess(tx, id);
        patch = { status: "disabled", invitationHash: null, invitationExpiresAt: null, invitationSentAt: null };
        break;
      case "resend":
      case "reinvite":
        if (before.status !== (change.action === "resend" ? "invited" : "disabled")) throw new StaffError("conflict");
        invitation = newInvitation();
        patch = { status: "invited", ...invitation.fields };
        break;
    }
    const [row] = await tx.update(staffAccounts).set(patch).where(eq(staffAccounts.accountId, id)).returning();
    await recordStaffAudit(tx, actor, {
      action: `staff.${change.action}`, targetType: "staff", targetId: id, targetLabel: row.email,
      before: accessSnapshot(before), after: accessSnapshot(row)
    });
    return { row, token: invitation?.token };
  });
}

export async function listStaff(token?: string) {
  await requireStaff(token, "staff.manage");
  return getDatabase().select(staffColumns).from(staffAccounts).orderBy(staffAccounts.email);
}

export const auditPageSize = 25;
export async function listStaffAudit(token: string | undefined, page = 1) {
  await requireStaff(token, "staff.manage");
  const rows = await getDatabase().select().from(staffAudit)
    .orderBy(desc(staffAudit.occurredAt), desc(staffAudit.id)).offset((page - 1) * auditPageSize).limit(auditPageSize + 1);
  return { entries: rows.slice(0, auditPageSize), hasMore: rows.length > auditPageSize };
}

export async function markInvitationSent(id: string, token: string) {
  await getDatabase().update(staffAccounts).set({ invitationSentAt: new Date() }).where(and(
    eq(staffAccounts.accountId, id), eq(staffAccounts.invitationHash, tokenHash(token))
  ));
}

// Trusted host operator entry point. No HTTP route calls it. Existing access is
// only replaced on deliberate recovery, and all outstanding proofs become invalid.
export async function bootstrapSuperadmin(recover = false) {
  const password = generateSuperadminPassword();
  const passwordHash = await hashStaffPassword(password);
  return getDatabase().transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(921703, 0)`);
    const [before] = await tx.select().from(staffAccounts).where(eq(staffAccounts.email, superadminEmail)).for("update");
    if (before && !recover) throw new StaffError("conflict");
    let row: StaffRow;
    if (!before) {
      const [account] = await tx.insert(accounts).values({ scope: "backoffice" }).returning({ id: accounts.id });
      [row] = await tx.insert(staffAccounts).values({
        accountId: account.id, email: superadminEmail, status: "active", activatedAt: new Date(), permissions: []
      }).returning();
    } else {
      await invalidateAccess(tx, before.accountId);
      [row] = await tx.update(staffAccounts).set({ status: "active", activatedAt: new Date(),
        invitationHash: null, invitationExpiresAt: null, invitationIssuedAt: null, invitationSentAt: null })
        .where(eq(staffAccounts.accountId, before.accountId)).returning();
    }
    await tx.insert(staffCredentials).values({ accountId: row.accountId, passwordHash });
    await recordStaffAudit(tx, null, {
      action: before ? "staff.superadmin_recovery" : "staff.superadmin_bootstrap", targetType: "staff",
      targetId: row.accountId, targetLabel: superadminEmail,
      before: before ? accessSnapshot(before) : undefined, after: accessSnapshot(row)
    });
    return { row, password };
  });
}

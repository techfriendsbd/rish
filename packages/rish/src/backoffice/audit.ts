import type { IdentityTransaction } from "../auth/identity-store.ts";
import { staffAudit, type AuditSnapshot } from "@rish/db/backoffice-schema";
import type { StaffAccess } from "./contracts.ts";

type AuditEvent = {
  action: string;
  targetType: string;
  targetId: string;
  targetLabel?: string;
  before?: AuditSnapshot;
  after?: AuditSnapshot;
};

// Call within the business mutation transaction. Supply only explicitly selected,
// non-secret fields. Never pass request bodies, credential records or documents.
export async function recordStaffAudit(tx: IdentityTransaction, actor: Pick<StaffAccess, "accountId" | "email"> | null, event: AuditEvent) {
  await tx.insert(staffAudit).values({
    ...event,
    actorAccountId: actor?.accountId ?? null,
    actorLabel: actor?.email ?? "system"
  });
}

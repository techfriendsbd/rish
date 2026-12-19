import { and, desc, eq, isNotNull, inArray, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { applications, applicationEvents } from "@rish/db/vendor-schema";
import { orders, subOrders, supportCases } from "@rish/db/order-schema";
import { staffAccounts } from "@rish/db/backoffice-schema";
import { allows, StaffError } from "../backoffice/contracts";
import { requireStaff } from "../backoffice/session";
import { launchMetrics } from "../observability/metrics";
import { recordStaffAudit } from "../backoffice/audit";
import type { IdentityTransaction } from "../auth/identity-store";

async function applicationsReport(tx: IdentityTransaction) {
  const backlog = await tx.select({ id: applications.id, status: applications.status, submittedAt: applications.submittedAt,
    updatedAt: applications.updatedAt }).from(applications).where(inArray(applications.status, ["submitted", "corrections"]))
    .orderBy(applications.submittedAt, applications.id);
  // Time from each submitted revision to its first review decision (including corrections).
  const decisions = await tx.execute<{ application_id: string; submission: number; submitted_at: Date; decided_at: Date; elapsed_hours: number }>(sql`
    select submitted.application_id, submitted.submission, submitted.occurred_at as submitted_at,
      min(decision.occurred_at) as decided_at, extract(epoch from (min(decision.occurred_at) - submitted.occurred_at))/3600 as elapsed_hours
    from ${applicationEvents} submitted join ${applicationEvents} decision on decision.application_id=submitted.application_id
      and decision.submission=submitted.submission and decision.occurred_at >= submitted.occurred_at
      and decision.kind in ('corrections','accepted','declined')
    where submitted.kind='submitted' group by submitted.application_id, submitted.submission, submitted.occurred_at
    order by decided_at desc`);
  const completed = decisions.map(row => ({ applicationId: row.application_id, submission: row.submission,
    submittedAt: row.submitted_at, decidedAt: row.decided_at, elapsedHours: Number(row.elapsed_hours) }));
  return { submitted: backlog.filter(r => r.status === "submitted").length, corrections: backlog.filter(r => r.status === "corrections").length,
    completed: completed.length, averageHours: completed.length ? completed.reduce((sum, r) => sum + r.elapsedHours, 0) / completed.length : null,
    backlog, decisions: completed };
}

async function operationsReport(tx: IdentityTransaction) {
  const exceptions = await tx.select({ id: subOrders.id, orderId: subOrders.orderId, shopName: subOrders.shopName,
    state: subOrders.fulfillmentState, changedAt: subOrders.changedAt }).from(subOrders).innerJoin(orders, eq(orders.id, subOrders.orderId))
    .where(and(eq(orders.status, "placed"), isNotNull(subOrders.exception))).orderBy(desc(subOrders.changedAt));
  const cases = await tx.select({ id: supportCases.id, orderId: supportCases.orderId, status: supportCases.status,
    ownerId: supportCases.ownerId, owner: staffAccounts.email, createdAt: supportCases.createdAt, updatedAt: supportCases.updatedAt })
    .from(supportCases).leftJoin(staffAccounts, eq(staffAccounts.accountId, supportCases.ownerId)).orderBy(desc(supportCases.updatedAt));
  const workload = new Map<string, { owner: string | null; open: number; resolved: number }>();
  for (const record of cases) {
    const key = record.ownerId ?? "unassigned";
    const owner = workload.get(key) ?? { owner: record.owner, open: 0, resolved: 0 };
    owner[record.status]++;
    workload.set(key, owner);
  }
  return { exceptions, cases, metrics: await launchMetrics(tx), open: cases.filter(r => r.status === "open").length, resolved: cases.filter(r => r.status === "resolved").length,
    workload: [...workload.values()].sort((a, b) => b.open - a.open) };
}

export async function workloadReport(token: string | undefined) {
  const actor = await requireStaff(token);
  if (!allows(actor, "vendor.application.read") && !allows(actor, "orders.read")) throw new StaffError("forbidden");
  return getDatabase().transaction(async tx => ({
    applications: allows(actor, "vendor.application.read") ? await applicationsReport(tx) : null,
    operations: allows(actor, "orders.read") ? await operationsReport(tx) : null
  }), { isolationLevel: "repeatable read", accessMode: "read only" });
}

const csvCell = (value: unknown) => {
  if (value == null) return '""';
  const text = value instanceof Date ? value.toISOString() : String(value);
  return '"' + (/^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
};
export type ReportKind = "applications" | "operations";
export async function exportWorkload(token: string | undefined, kind: ReportKind) {
  return getDatabase().transaction(async tx => {
    const actor = await requireStaff(token, kind === "applications" ? "vendor.application.read" : "orders.read", tx);
    let records: unknown[][];
    if (kind === "applications") {
      const data = await applicationsReport(tx);
      records = [["record_type", "application_id", "status", "submission", "submitted_at", "decided_or_updated_at", "elapsed_hours"],
        ...data.backlog.map(r => ["backlog", r.id, r.status, "", r.submittedAt, r.updatedAt, ""]),
        ...data.decisions.map(r => ["decision", r.applicationId, "", r.submission, r.submittedAt, r.decidedAt, r.elapsedHours])];
    } else {
      const data = await operationsReport(tx);
      records = [["record_type", "record_id", "order_id", "status", "shop", "owner", "created_at", "updated_at"],
        ...data.exceptions.map(r => ["parcel_exception", r.id, r.orderId, r.state, r.shopName, "", "", r.changedAt]),
        ...data.cases.map(r => ["support_case", r.id, r.orderId, r.status, "", r.owner, r.createdAt, r.updatedAt])];
    }
    await recordStaffAudit(tx, actor, { action: "report.export", targetType: "marketplace.report", targetId: kind,
      after: { records: records.length - 1 } });
    return records.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  });
}

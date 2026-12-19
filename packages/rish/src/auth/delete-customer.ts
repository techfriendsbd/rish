import { z } from "zod";
import { randomUUID } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { getDatabase } from "@rish/db";
import { accounts, identities, sessions } from "@rish/db/identity-schema";
import { checkoutQuotes, orders, orderAccess, parcelEvents } from "@rish/db/order-schema";
import { journeyOrders, journeyEvents } from "@rish/db/observability-schema";
import { specReports } from "@rish/db/catalog-schema";
import { validOpaqueToken, tokenHash } from "./tokens";

export const accountDeletionSchema = z.strictObject({ confirm: z.literal(true) });

export async function deleteCustomerAccount(token: string | undefined) {
  if (!validOpaqueToken(token)) return false;
  return getDatabase().transaction(async tx => {
    // Coordinate with payment confirmation, fulfillment, and order placement.
    await tx.execute(sql`select pg_advisory_xact_lock(921704)`);
    const condition = and(eq(sessions.tokenHash, tokenHash(token)), eq(identities.scope, "customer"), gt(sessions.expiresAt, new Date()));
    const [credential] = await tx.select({ accountId: identities.accountId, scope: identities.scope, provider: identities.provider, subject: identities.subject })
      .from(sessions).innerJoin(identities, eq(identities.id, sessions.identityId)).where(condition);
    if (!credential) return false;
    // Sign-in takes this same credential lock before creating or renewing a session.
    await tx.execute(sql`select pg_advisory_xact_lock(921701, hashtext(${JSON.stringify([credential.scope, credential.provider, credential.subject])}))`);
    const [active] = await tx.select({ accountId: identities.accountId }).from(sessions)
      .innerJoin(identities, eq(identities.id, sessions.identityId)).where(condition);
    if (!active || active.accountId !== credential.accountId) return false;
    const owner = `account:${active.accountId}`, anonymous = randomUUID(), retainedOwner = `deleted:${anonymous}`;
    // Keep transaction, payment and parcel snapshots for fulfillment and reconciliation.
    // Sever the account's ownership and remove its recovery grants and unplaced quotes.
    const relatedJourneys = tx.select({ id: journeyOrders.journeyId }).from(journeyOrders).innerJoin(orders, eq(orders.id, journeyOrders.orderId)).where(eq(orders.ownerKey, owner));
    await tx.delete(journeyEvents).where(sql`${journeyEvents.journeyId} in (${relatedJourneys})`);
    await tx.delete(journeyOrders).where(sql`${journeyOrders.journeyId} in (${relatedJourneys})`);
    await tx.delete(orderAccess).where(eq(orderAccess.ownerKey, owner));
    await tx.delete(checkoutQuotes).where(eq(checkoutQuotes.ownerKey, owner));
    await tx.update(orders).set({ accountId: null, ownerKey: retainedOwner }).where(eq(orders.ownerKey, owner));
    await tx.update(parcelEvents).set({ actorId: retainedOwner }).where(and(eq(parcelEvents.actorType, "buyer"), eq(parcelEvents.actorId, owner)));
    await tx.update(specReports).set({ reporterId: anonymous }).where(eq(specReports.reporterId, active.accountId));
    await tx.delete(accounts).where(and(eq(accounts.id, active.accountId), eq(accounts.scope, "customer")));
    // Identity credentials, all sessions and the account cart cascade with the account.
    return true;
  });
}

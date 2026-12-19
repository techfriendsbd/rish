import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { orders } from "@rish/db/order-schema";
import { getDatabase } from "@rish/db";
import { commerceCounters, journeyEvents, journeyOrders } from "@rish/db/observability-schema";

export const journeySchema = z.strictObject({ journeyId: z.uuid(), stage: z.enum(["search", "product", "cart"]) });
export async function recordJourney(data: z.infer<typeof journeySchema>) {
  await getDatabase().insert(journeyEvents).values(data).onConflictDoNothing();
}
export async function linkJourneyOrder(id: string | null, orderId: string) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return;
  try { await getDatabase().transaction(async tx => {
    const [order] = await tx.select({ owner: orders.ownerKey }).from(orders).where(eq(orders.id, orderId)).for("update");
    if (order && !order.owner.startsWith("deleted:")) await tx.insert(journeyOrders).values({ journeyId: parsed.data, orderId }).onConflictDoNothing();
  }); }
  catch { console.error(JSON.stringify({ event: "commerce.telemetry_unavailable", operation: "journey.order", alert: true })); }
}

type Operation = "checkout.quote" | "checkout.place" | "payment.start" | "payment.notification";
export async function recordCommerceOutcome(operation: Operation, outcome: string, alert: boolean) {
  const at = new Date();
  const signal = { event: "commerce.outcome", operation, outcome, alert, at: at.toISOString() };
  if (alert) console.error(JSON.stringify(signal));
  else console.info(JSON.stringify(signal));
  try {
    await getDatabase().insert(commerceCounters).values({ day: at.toISOString().slice(0, 10), operation, outcome, alertCount: alert ? 1 : 0, lastAt: at })
      .onConflictDoUpdate({ target: [commerceCounters.day, commerceCounters.operation, commerceCounters.outcome], set: {
        count: sql`${commerceCounters.count} + 1`, alertCount: sql`${commerceCounters.alertCount} + ${alert ? 1 : 0}`, lastAt: at
      } });
  } catch {
    console.error(JSON.stringify({ event: "commerce.telemetry_unavailable", operation, alert: true, at: at.toISOString() }));
  }
}
export async function monitoredResponse(operation: Operation, fn: () => Promise<Response>) {
  const response = await fn();
  if (response.status === 409 || response.status >= 500) await recordCommerceOutcome(operation, `http_${response.status}`, response.status >= 500);
  return response;
}

import type { connectDatabase } from "@rish/db";
import type { FulfillmentNotice, FulfillmentNotificationProvider } from "./provider.ts";

// Lock and acknowledge one outbox entry per transaction. A retry uses the same provider idempotency key.
export async function deliverNextNotice(db: ReturnType<typeof connectDatabase>, provider: FulfillmentNotificationProvider) {
  return db.begin(async tx => {
    const [notice] = await tx<(FulfillmentNotice & { attempts: number })[]>`
      select event_id as "eventId", phone, locale, message, attempts
      from rish_order.fulfillment_notices
      where sent_at is null and next_attempt_at <= now()
      order by next_attempt_at, event_id for update skip locked limit 1
    `;
    if (!notice) return false;
    let sent = false;
    try {
      const { eventId, phone, locale, message } = notice;
      sent = await provider.send({ eventId, phone, locale, message });
    } catch { console.warn("Fulfillment notification delivery failed; retrying."); }
    if (sent) await tx`update rish_order.fulfillment_notices set sent_at = now(), attempts = attempts + 1 where event_id = ${notice.eventId}`;
    else {
      const delay = Math.min(3600, 30 * 2 ** Math.min(notice.attempts, 7));
      await tx`update rish_order.fulfillment_notices set attempts = attempts + 1, next_attempt_at = now() + ${delay} * interval '1 second' where event_id = ${notice.eventId}`;
    }
    return true;
  });
}


// The delivery service must honor the event ID as its idempotency key.
export type FulfillmentNotice = { eventId: string; phone: string; locale: "en" | "bn"; message: string };
export interface FulfillmentNotificationProvider {
  send(notice: FulfillmentNotice): Promise<boolean>;
}
export function configuredNotificationProvider(): FulfillmentNotificationProvider | null {
  const endpoint = process.env.RISH_FULFILLMENT_SMS_URL;
  const token = process.env.RISH_FULFILLMENT_SMS_TOKEN;
  if (!endpoint || !token) return null;
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid fulfillment SMS endpoint.");
  return {
    async send(notice) {
      const result = await fetch(url, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json", "Idempotency-Key": notice.eventId },
        body: JSON.stringify(notice), signal: AbortSignal.timeout(10_000), redirect: "error"
      });
      return result.ok;
    }
  };
}

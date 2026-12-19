import { connectDatabase } from "./client.ts";

const db = connectDatabase(1);
let stopping = false;
let nextPrune = 0;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });

try {
  while (!stopping) {
    try {
      const [result] = await db<{ expired: number }[]>`select rish_order.expire_holds() as expired`;
      if (result.expired) console.log("Expired unpaid orders:", result.expired);
      if (Date.now() >= nextPrune) {
        await db`delete from rish_observability.journey_events where occurred_at < now() - interval '30 days'`;
        await db`delete from rish_observability.journey_orders where occurred_at < now() - interval '30 days'`;
        nextPrune = Date.now() + 86_400_000;
      }
      if (result.expired === 100) continue;
    } catch {
      console.error("Order hold expiry failed; retrying.");
    }
    await new Promise(resolve => setTimeout(resolve, 30_000));
  }
} finally {
  await db.end({ timeout: 5 });
}

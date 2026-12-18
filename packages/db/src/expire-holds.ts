import { connectDatabase } from "./client.ts";

const db = connectDatabase(1);
let stopping = false;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });

try {
  while (!stopping) {
    try {
      const [result] = await db<{ expired: number }[]>`select rish_order.expire_holds() as expired`;
      if (result.expired) console.log("Expired unpaid orders:", result.expired);
      if (result.expired === 100) continue;
    } catch {
      console.error("Order hold expiry failed; retrying.");
    }
    await new Promise(resolve => setTimeout(resolve, 30_000));
  }
} finally {
  await db.end({ timeout: 5 });
}

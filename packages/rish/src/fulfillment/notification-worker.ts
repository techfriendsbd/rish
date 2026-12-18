import { connectDatabase } from "@rish/db";
import { configuredNotificationProvider } from "./provider.ts";
import { deliverNextNotice } from "./outbox.ts";

const provider = configuredNotificationProvider();
const db = connectDatabase(1);
let stopping = false;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });
if (!provider) console.log("Fulfillment SMS provider is unconfigured. Order updates remain in the outbox.");
try {
  while (!stopping) {
    try { if (provider && await deliverNextNotice(db, provider)) continue; }
    catch { console.error("Fulfillment outbox failed; retrying."); }
    await new Promise(resolve => setTimeout(resolve, 15_000));
  }
} finally { await db.end({ timeout: 5 }); }

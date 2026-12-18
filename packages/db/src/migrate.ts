import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connectDatabase } from "./client.ts";

const migrationsFolder = fileURLToPath(new URL("../migrations/", import.meta.url));
const client = connectDatabase(2);

try {
  // Hold the lock on a dedicated session while Drizzle uses the other connection.
  const lock = await client.reserve();
  try {
    await lock`select pg_advisory_lock(921700, 0)`;
    await migrate(drizzle({ client }), { migrationsFolder });
    console.log("Rish migrations are up to date.");
  } finally {
    await lock`select pg_advisory_unlock(921700, 0)`;
    await lock.release();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Rish migration failed.");
  process.exitCode = 1;
} finally {
  await client.end({ timeout: 5 });
}

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";

const databaseUrl = z.url({ protocol: /^postgres(?:ql)?$/ });

export function connectDatabase(max = 5) {
  const url = databaseUrl.safeParse(process.env.DATABASE_URL);
  if (!url.success) throw new Error("Set DATABASE_URL to a PostgreSQL connection URL.");
  return postgres(url.data, { max, connect_timeout: 4, idle_timeout: 20 });
}

let database: ReturnType<typeof createDatabase> | undefined;

function createDatabase() {
  return drizzle({ client: connectDatabase() });
}

export function getDatabase() {
  database ??= createDatabase();
  return database;
}

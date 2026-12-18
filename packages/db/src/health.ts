import { sql } from "drizzle-orm";
import { getDatabase } from "./client";

export async function healthResponse(app: "storefront" | "vendor" | "backoffice") {
  let ready = false;
  try {
    const [result] = await getDatabase().execute<{ migrated: boolean }>(
      sql`select to_regnamespace('rish_foundation') is not null and to_regclass('rish_auth.sessions') is not null and (${app} <> 'backoffice' or to_regclass('rish_backoffice.audit') is not null) as migrated`
    );
    ready = result?.migrated === true;
  } catch {
    // Connection details stay private.
  }

  return Response.json(
    {
      status: ready ? "ok" : "unavailable",
      app,
      revision: process.env.RISH_BUILD_REVISION || "local"
    },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}

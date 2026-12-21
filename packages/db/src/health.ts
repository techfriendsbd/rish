import { sql } from "drizzle-orm";
import { getDatabase } from "./client";

export async function healthResponse(app: "storefront" | "vendor" | "backoffice") {
  let ready = false;
  try {
    const [result] = await getDatabase().execute<{ migrated: boolean }>(
      sql`select to_regnamespace('rish_foundation') is not null and to_regclass('rish_auth.sessions') is not null and (${app} <> 'backoffice' or (to_regclass('rish_backoffice.audit') is not null and to_regclass('rish_backoffice.staff_credentials') is not null)) and (${app} = 'storefront' or to_regclass('rish_vendor.shop_memberships') is not null) and (${app} <> 'storefront' or (to_regclass('rish_order.orders') is not null and to_regclass('rish_order.stock_reservations') is not null and to_regprocedure('rish_order.expire_holds()') is not null and to_regclass('rish_cart.carts') is not null and to_regclass('rish_storefront.campaigns') is not null and to_regclass('rish_storefront.product_discovery') is not null and to_regclass('rish_storefront.shop_performance') is not null)) and to_regclass('rish_observability.commerce_counters') is not null and to_regclass('rish_backoffice.marketplace_settings') is not null and to_regclass('rish_finance.payout_runs') is not null and to_regclass('rish_finance.cod_collections') is not null and to_regclass('rish_order.parcel_events') is not null and to_regclass('rish_order.fulfillment_notices') is not null and to_regclass('rish_order.support_cases') is not null and to_regclass('rish_catalog.offers') is not null and to_regclass('rish_catalog.offer_photos') is not null and to_regclass('rish_catalog.spec_reports_reporter_id_created_at_index') is not null as migrated`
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

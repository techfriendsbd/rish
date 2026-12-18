import { healthResponse } from "@rish/db/health";

export const dynamic = "force-dynamic";

export function GET() {
  return healthResponse("storefront");
}

import { staffOrders } from "@rish/core/fulfillment";
import { staffEndpoint, staffJson, staffToken } from "@rish/core/backoffice";

export async function GET(request: Request) {
  return staffEndpoint(async () => staffJson(await staffOrders(await staffToken(request), new URL(request.url).searchParams.get("q") ?? "")));
}

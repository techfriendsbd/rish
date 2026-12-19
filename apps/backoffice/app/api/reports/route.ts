import { workloadReport } from "@rish/core/marketplace/reports";
import { staffEndpoint, staffJson, staffToken } from "@rish/core/backoffice";

export async function GET(request: Request) {
  return staffEndpoint(async () => staffJson(await workloadReport(await staffToken(request))));
}

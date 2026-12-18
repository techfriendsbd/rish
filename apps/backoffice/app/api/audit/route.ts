import { staffEndpoint, staffJson, staffToken } from "@rish/core/backoffice";
import { listStaffAudit } from "@rish/core/backoffice/staff";

export async function GET(request: Request) {
  return staffEndpoint(async () => {
    const page = Number(new URL(request.url).searchParams.get("page") || 1);
    return staffJson(await listStaffAudit(await staffToken(request), Number.isSafeInteger(page) && page > 0 && page < 1000000 ? page : 1));
  });
}

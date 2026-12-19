import { exportWorkload } from "@rish/core/marketplace/reports";
import { staffEndpoint, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";

export async function GET(request: Request) {
  return staffEndpoint(async () => {
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind !== "applications" && kind !== "operations") throw new StaffError("invalid");
    const csv = await exportWorkload(await staffToken(request), kind);
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="rish-${kind}.csv"`, "Cache-Control": "no-store" } });
  });
}

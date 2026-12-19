import { payoutExport } from "@rish/core/finance";
import { staffEndpoint, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import { uuidSchema } from "@rish/core/vendor/http";

export async function GET(request: Request, context: RouteContext<"/api/finance/payouts/[id]/export">) {
  return staffEndpoint(async () => {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) throw new StaffError("missing");
    const result = await payoutExport(await staffToken(request), id);
    return new Response(result.content, { headers: { "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.filename}"`, "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff" } });
  });
}

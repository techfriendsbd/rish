import { requireBackoffice, staffEndpoint, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import { privateFile, uuidSchema } from "@rish/core/vendor/http";
import { reviewerDocument } from "@rish/core/vendor/review";

export async function GET(request: Request, { params }: RouteContext<"/api/vendor-documents/[id]">) {
  return staffEndpoint(async () => {
    await requireBackoffice(request, "vendor.document.read");
    const id = uuidSchema.safeParse((await params).id);
    if (!id.success) throw new StaffError("missing");
    return privateFile(await reviewerDocument(await staffToken(request), id.data));
  });
}

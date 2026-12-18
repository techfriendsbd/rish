import { checkStaffMutation, requireBackoffice, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
import { reviewSchema } from "@rish/core/vendor/contracts";
import { uuidSchema } from "@rish/core/vendor/http";
import { decideApplication, reviewApplication } from "@rish/core/vendor/review";

export async function GET(request: Request, { params }: RouteContext<"/api/applications/[id]">) {
  return staffEndpoint(async () => {
    await requireBackoffice(request, "vendor.application.read");
    const id = uuidSchema.safeParse((await params).id);
    if (!id.success) throw new StaffError("missing");
    return staffJson(await reviewApplication(await staffToken(request), id.data));
  });
}

export async function POST(request: Request, { params }: RouteContext<"/api/applications/[id]">) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    await requireBackoffice(request, "vendor.application.decide");
    const id = uuidSchema.safeParse((await params).id);
    const body = reviewSchema.safeParse(await staffRequestBody(request));
    if (!id.success) throw new StaffError("missing");
    if (!body.success) throw new StaffError("invalid");
    return staffJson(await decideApplication(await staffToken(request), id.data, body.data));
  });
}

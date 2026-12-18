import { applicantDocument } from "@rish/core/vendor";
import { privateFile, requireApplicant, validId, vendorEndpoint } from "@rish/core/vendor/http";

export async function GET(_request: Request, { params }: RouteContext<"/api/documents/[id]">) {
  return vendorEndpoint(async () => privateFile(await applicantDocument(await requireApplicant(), validId((await params).id))));
}

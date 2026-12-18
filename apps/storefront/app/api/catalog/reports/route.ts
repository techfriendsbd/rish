import { ensureGuestSession, getAppSession } from "@rish/core/auth";
import { VendorError } from "@rish/core/vendor/contracts";
import { reportSpecification } from "@rish/core/catalog";
import { reportSchema } from "@rish/core/catalog/contracts";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    const session = await getAppSession("customer");
    const reporterId = session?.accountId ?? (await ensureGuestSession())?.id;
    if (!reporterId) throw new VendorError("unavailable");
    return vendorJson(await reportSpecification(await readVendorJson(request, reportSchema), reporterId), 201);
  });
}

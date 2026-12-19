import { journeySchema, recordJourney } from "@rish/core/observability";
import { checkVendorMutation, readVendorJson, vendorEndpoint } from "@rish/core/vendor/http";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    await recordJourney(await readVendorJson(request, journeySchema));
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  });
}

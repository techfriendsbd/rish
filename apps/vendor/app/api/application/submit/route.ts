import { submitApplication } from "@rish/core/vendor";
import { profileSchema } from "@rish/core/vendor/contracts";
import { checkVendorMutation, readVendorJson, requireApplicant, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
import { getPreferences } from "@rish/core/server-preferences";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    checkVendorMutation(request);
    const profile = await readVendorJson(request, profileSchema);
    const { locale } = await getPreferences();
    return vendorJson({ id: await submitApplication(session, profile, locale) }, 201);
  });
}

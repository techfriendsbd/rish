import { getOwnApplication, saveApplication } from "@rish/core/vendor";
import { draftSchema } from "@rish/core/vendor/contracts";
import { checkVendorMutation, readVendorJson, requireApplicant, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
import { getPreferences } from "@rish/core/server-preferences";

export async function GET() {
  return vendorEndpoint(async () => vendorJson({ data: await getOwnApplication(await requireApplicant()) }));
}

export async function PUT(request: Request) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    checkVendorMutation(request);
    const profile = await readVendorJson(request, draftSchema);
    const { locale } = await getPreferences();
    return vendorJson({ id: await saveApplication(session, profile, locale) });
  });
}

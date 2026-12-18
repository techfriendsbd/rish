import { uploadDocument } from "@rish/core/vendor";
import { documentKindSchema, VendorError } from "@rish/core/vendor/contracts";
import { checkVendorMutation, readUpload, requireApplicant, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
import { getPreferences } from "@rish/core/server-preferences";

export async function PUT(request: Request, { params }: RouteContext<"/api/application/documents/[kind]">) {
  return vendorEndpoint(async () => {
    const session = await requireApplicant();
    checkVendorMutation(request);
    const parsed = documentKindSchema.safeParse((await params).kind);
    if (!parsed.success) throw new VendorError("missing");
    const file = await readUpload(request);
    const { locale } = await getPreferences();
    return vendorJson({ document: await uploadDocument(session, locale, parsed.data, file) });
  });
}

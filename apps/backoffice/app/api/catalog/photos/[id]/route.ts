import { staffOfferPhoto } from "@rish/core/catalog";
import { privateFile, uuidSchema } from "@rish/core/vendor/http";
import { requireBackoffice, staffEndpoint } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";
export async function GET(request: Request, { params }: RouteContext<"/api/catalog/photos/[id]">) {
  return staffEndpoint(async () => {
    await requireBackoffice(request, "catalog.read");
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new StaffError("missing");
    return privateFile(await staffOfferPhoto(id), true);
  });
}

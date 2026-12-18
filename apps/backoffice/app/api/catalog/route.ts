import { catalogDefinitions, staffCatalog, writeCatalog } from "@rish/core/catalog";
import { staffWriteSchema } from "@rish/core/catalog/contracts";
import { checkStaffMutation, requireBackoffice, staffEndpoint, staffJson, staffRequestBody, staffToken } from "@rish/core/backoffice";
import { StaffError } from "@rish/core/backoffice/contracts";

export async function GET(request: Request) {
  return staffEndpoint(async () => {
    await requireBackoffice(request, "catalog.read");
    return staffJson(new URL(request.url).searchParams.has("definitions") ? await catalogDefinitions() : await staffCatalog());
  });
}

export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    await requireBackoffice(request, "catalog.moderate");
    const parsed = staffWriteSchema.safeParse(await staffRequestBody(request));
    if (!parsed.success) throw new StaffError("invalid");
    return staffJson(await writeCatalog(await staffToken(request), parsed.data));
  });
}

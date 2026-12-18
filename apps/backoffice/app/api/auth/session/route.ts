import { staffEndpoint, staffJson, staffToken } from "@rish/core/backoffice";
import { readStaffPrincipal } from "@rish/core/backoffice/session";

export async function GET(request: Request) {
  return staffEndpoint(async () => {
    const principal = await readStaffPrincipal(await staffToken(request));
    return staffJson({ session: principal && { ...principal, scope: "backoffice" } });
  });
}

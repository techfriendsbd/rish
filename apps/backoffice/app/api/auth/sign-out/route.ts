import { checkStaffMutation, signOutBackoffice, staffEndpoint, staffJson } from "@rish/core/backoffice";

export async function POST(request: Request) {
  return staffEndpoint(async () => {
    checkStaffMutation(request, true);
    await signOutBackoffice(request);
    return staffJson({ signedOut: true });
  });
}

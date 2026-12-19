import { cookies } from "next/headers";
import { clearAuthCookie, readAuthCookie } from "@rish/core/auth";
import { identityCookies } from "@rish/core/auth/contracts";
import { accountDeletionSchema, deleteCustomerAccount } from "@rish/core/auth/delete-customer";
import { checkVendorMutation, readVendorJson, vendorEndpoint, vendorJson } from "@rish/core/vendor/http";
import { recentCookie } from "../../../components/recent";

export async function POST(request: Request) {
  return vendorEndpoint(async () => {
    checkVendorMutation(request);
    await readVendorJson(request, accountDeletionSchema);
    if (!await deleteCustomerAccount(await readAuthCookie(identityCookies.customer))) return vendorJson({ error: "unauthorized" }, 401);
    await Promise.all([clearAuthCookie(identityCookies.customer), clearAuthCookie(identityCookies.customerEmail),
      clearAuthCookie(identityCookies.guest), clearAuthCookie(identityCookies.google)]);
    (await cookies()).delete(recentCookie);
    return vendorJson({ deleted: true });
  });
}

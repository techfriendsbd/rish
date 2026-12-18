import { clearAuthCookie, getGuestSession } from "@rish/core/auth";
import { identityCookies } from "@rish/core/auth/contracts";
import { mergeGuestCart } from "@rish/core/cart/service";
import { completeGoogleSignIn } from "@rish/core/auth/google";

export async function GET(request: Request) {
  const guest = await getGuestSession();
  const notice = await completeGoogleSignIn(new URL(request.url).searchParams,
    guest ? (tx, accountId) => mergeGuestCart(tx, accountId, guest) : undefined);
  if (!notice && guest) await clearAuthCookie(identityCookies.guest);
  return new Response(null, {
    status: 303,
    headers: {
      Location: notice ? `/sign-in?notice=${notice}` : "/sign-in",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer"
    }
  });
}

import { completeGoogleSignIn } from "@rish/core/auth/google";

export async function GET(request: Request) {
  const notice = await completeGoogleSignIn(new URL(request.url).searchParams);
  return new Response(null, {
    status: 303,
    headers: {
      Location: notice ? `/sign-in?notice=${notice}` : "/sign-in",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer"
    }
  });
}

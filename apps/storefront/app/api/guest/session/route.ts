import { getGuestSession } from "@rish/core/auth";

export async function GET() {
  return Response.json({ guest: await getGuestSession() }, { headers: { "Cache-Control": "no-store" } });
}

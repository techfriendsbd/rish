import { cookies } from "next/headers";
import { recordProductView } from "@rish/core/storefront/search";
import { uuidSchema } from "@rish/core/vendor/http";
import { readRecent, recentCookie, recentMaxAge } from "../../../components/recent";

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
  const id = uuidSchema.safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return new Response(null, { status: 400 });
  const jar = await cookies();
  const recent = readRecent(jar.get(recentCookie)?.value);
  if (recent[0] === id.data) return new Response(null, { status: 204 });
  try {
    if (!recent.includes(id.data)) await recordProductView(id.data);
    jar.set(recentCookie, [id.data, ...recent.filter(item => item !== id.data)].slice(0, 10).join("."), {
      path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
      maxAge: recentMaxAge
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Unable to record storefront product view", error instanceof Error ? error.name : "Unknown");
    return new Response(null, { status: 503 });
  }
}

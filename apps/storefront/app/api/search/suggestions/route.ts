import { localeSchema } from "@rish/core/i18n";
import { readQuery } from "@rish/core/storefront/query";
import { suggestions } from "@rish/core/storefront/search";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const { q } = readQuery(params);
  const locale = localeSchema.safeParse(params.get("locale"));
  if (!q || q.length < 2) return Response.json([], { headers });
  try {
    return Response.json(await suggestions(q, locale.data ?? "en"), { headers });
  } catch (error) {
    console.error("Unable to read storefront suggestions", error instanceof Error ? error.name : "Unknown");
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}

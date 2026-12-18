import { publicCatalog } from "@rish/core/catalog";

export async function GET() {
  return Response.json(await publicCatalog(), { headers: { "Cache-Control": "no-store" } });
}

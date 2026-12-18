import { readCampaignSchedule } from "@rish/core/storefront/campaigns";

export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await readCampaignSchedule(), { headers });
  } catch (error) {
    console.error("Unable to read campaign schedule", error instanceof Error ? error.name : "Unknown");
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}

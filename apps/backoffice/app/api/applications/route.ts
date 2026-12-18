import { staffEndpoint, staffJson, staffToken } from "@rish/core/backoffice";
import { queueOptions } from "@rish/core/vendor/contracts";
import { reviewQueue } from "@rish/core/vendor/review";

export async function GET(request: Request) {
  return staffEndpoint(async () => staffJson(await reviewQueue(await staffToken(request), queueOptions(new URL(request.url).searchParams))));
}

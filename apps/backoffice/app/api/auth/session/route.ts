import { getAppSession, sessionResponse } from "@rish/core/auth";

export async function GET() {
  return sessionResponse(await getAppSession("backoffice"));
}

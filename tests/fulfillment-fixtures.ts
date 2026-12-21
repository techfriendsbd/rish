import { randomUUID } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import type { connectDatabase } from "../packages/db/src/client";
import type { createCartFixture } from "./cart-fixtures";
import { opaqueToken, tokenHash } from "../packages/rish/src/auth/tokens";
import { signStaffToken } from "../packages/rish/src/backoffice/jwt";

type Fixture = Awaited<ReturnType<typeof createCartFixture>>;
export type FixtureAuth = { vendorTokens: string[]; staffToken: string; readOnlyToken: string; staffIds: string[] };
export type LiveFixture = Fixture & FixtureAuth;

export async function seedAuth(db: ReturnType<typeof connectDatabase>, fixture: Fixture): Promise<FixtureAuth> {
  const tokens = await db.begin(async tx => {
    const vendorTokens: string[] = [];
    for (const shopId of fixture.shopIds) {
      const [row] = await tx<{ account_id: string; email: string }[]>`select a.account_id, a.email from rish_vendor.applications a join rish_vendor.shops s on s.application_id = a.id where s.id = ${shopId}`;
      const [identity] = await tx`insert into rish_auth.identities (account_id, scope, provider, subject, email)
        values (${row.account_id}, 'vendor', 'email', ${row.email}, ${row.email}) returning id`;
      await tx`insert into rish_vendor.shop_memberships (shop_id, account_id) values (${shopId}, ${row.account_id})`;
      const token = opaqueToken();
      await tx`insert into rish_auth.sessions (token_hash, identity_id, expires_at) values (${tokenHash(token)}, ${identity.id}, now() + interval '1 hour')`;
      vendorTokens.push(token);
    }
    const staffIds = [], staffTokens = [];
    for (const permissions of [["orders.read", "orders.support", "finance.read", "finance.manage"], ["orders.read", "finance.read"]]) {
      const accountId = randomUUID();
      const expiresAt = new Date(Math.floor(Date.now() / 1000 + 900) * 1000);
      await tx`insert into rish_auth.accounts (id, scope) values (${accountId}, 'backoffice')`;
      await tx`insert into rish_backoffice.staff_accounts (account_id, email, status, permissions)
        values (${accountId}, ${accountId + "@example.invalid"}, 'active', ${permissions}::text[])`;
      await tx`insert into rish_backoffice.staff_credentials (account_id, password_hash) values (${accountId}, 'fixture-only')`;
      const [session] = await tx`insert into rish_backoffice.sessions (account_id, expires_at) values (${accountId}, ${expiresAt}) returning id`;
      staffIds.push(accountId);
      staffTokens.push(await signStaffToken(accountId, session.id, expiresAt));
    }
    return { vendorTokens, staffToken: staffTokens[0], readOnlyToken: staffTokens[1], staffIds };
  });
  return tokens;
}

export async function auth(context: BrowserContext, origin: string, scope: string, token: string) {
  // Release builds use the __Host cookie; development uses the unprefixed cookie.
  await context.addCookies([
    { name: "rish_" + scope + "_session", value: token, url: origin, httpOnly: true },
    { name: "__Host-rish_" + scope + "_session", value: token, url: origin.replace(/^http:/, "https:"), secure: true, httpOnly: true }
  ]);
}
export async function post(context: BrowserContext, origin: string, url: string, data: unknown) {
  return context.request.post(url, { data, headers: { Origin: origin } });
}

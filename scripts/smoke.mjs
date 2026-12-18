import assert from "node:assert/strict";

const [baseUrl, revision] = process.argv.slice(2);
if (!baseUrl || !revision) {
  console.error("Usage: pnpm release:smoke <base URL> <expected revision>");
  process.exit(2);
}

const apps = [
  ["storefront", "/", "/api/health"],
  ["vendor", "/vendor", "/vendor/api/health"],
  ["backoffice", "/backoffice", "/backoffice/api/health"]
];

for (const [app, path, health] of apps) {
  const page = await fetch(new URL(path, baseUrl), { signal: AbortSignal.timeout(12000) });
  assert.equal(page.status, 200, path);
  assert.ok((await page.text()).includes(`data-app="${app}"`), path);
  const api = await fetch(new URL(health, baseUrl), { signal: AbortSignal.timeout(12000) });
  assert.equal(api.status, 200, health);
  assert.deepEqual(await api.json(), { status: "ok", app, revision }, health);
  console.log(`${path} and ${health} passed for ${revision}.`);
}

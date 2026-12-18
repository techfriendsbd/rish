import { defineConfig } from "@playwright/test";

const baseURL = process.env.RISH_TEST_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  outputDir: "test-results",
  workers: 3,
  fullyParallel: true,
  use: { baseURL, trace: "retain-on-failure" },
  webServer: process.env.RISH_TEST_URL ? undefined : {
    command: "pnpm dev",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 90_000
  }
});

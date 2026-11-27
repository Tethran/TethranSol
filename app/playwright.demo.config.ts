import { defineConfig } from "@playwright/test";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "e2e",
  testMatch: /demo-mode\.spec\.ts/,
  outputDir: "e2e-artifacts/demo-mode",
  timeout: 180_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: BASE,
    viewport: { width: 1440, height: 900 },
    screenshot: "off",
    video: "off",
    trace: "retain-on-failure",
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    channel: "chrome",
  },
  // Reuse the already-running dev server.
});

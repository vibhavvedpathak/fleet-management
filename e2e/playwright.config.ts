import { defineConfig } from "@playwright/test";

// Start the app first: docker compose up --build --wait
export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  globalTeardown: "./remove-test-data.ts",
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    // Uses the Edge browser that Windows already has. On another system set BROWSER=chrome.
    channel: process.env.BROWSER ?? "msedge",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});

import { defineConfig, devices } from "@playwright/test";

const PORT = 3300;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    {
      name: "phone-390",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: "desktop-1280",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // In-process Postgres: the tests need no database server.
    env: {
      DATABASE_URL: "pglite:memory",
      E2E: "1",
      STRIPE_MOCK: "1",
      STRIPE_WEBHOOK_SECRET: "whsec_e2e_mock_honor_stand",
      HONOR_STAND_ADMIN_KEY: "e2e-admin-key-honor-stand-32chars",
      PREORDERS_ENABLED: "1",
    },
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});

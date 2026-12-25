// @ts-check

const { defineConfig, devices } = require("@playwright/test");

const PORT = 4173;
const WEB_DIR = process.env.TXPROJ_E2E_WEB_DIR || ".playwright-web";
if (!/^[a-zA-Z0-9_./-]+$/.test(WEB_DIR)) throw new Error("Unsafe E2E web output path.");

module.exports = defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure"
  },
  webServer: {
    command: `npm run build:web -- --out-dir ${WEB_DIR} && python3 -m http.server ${PORT} --directory ${WEB_DIR}`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] }
    }
  ]
});

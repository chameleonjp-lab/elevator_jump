import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 75_000,
  expect: { timeout: 12_000 },
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    locale: "ja-JP",
    viewport: { width: 402, height: 700 },
    hasTouch: true,
    isMobile: true,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        launchOptions: {
          args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        },
      },
    },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  webServer: process.env.PAGES_SMOKE_URL ? undefined : {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  },
});

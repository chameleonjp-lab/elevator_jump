import { expect, test } from "@playwright/test";

test("the home works before 3D loads and opens the first practice on the published route", async ({ page }, testInfo) => {
  const publicUrl = process.env.PAGES_SMOKE_URL;
  const url = publicUrl ?? "./";
  const loadingTimeout = publicUrl ? 60_000 : 12_000;
  if (publicUrl) test.setTimeout(100_000);
  const requests: string[] = [];
  page.on("requestfailed", request => {
    requests.push(request.method() + " " + request.url() + " " + request.failure()?.errorText);
  });
  page.on("response", response => {
    if (response.url().includes("/models/")) requests.push(response.status() + " " + response.url());
  });
  // A deployment check must never send a play count or score to the real service.
  await page.route("**/rest/v1/rpc/**", route => route.abort());
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  let release!: () => void;
  const allowed = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/models/*.glb", async route => {
    await allowed;
    await route.continue();
  });
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".mode-cards button")).toHaveCount(3);
    await expect(page.locator("#stage")).toBeHidden();
    await page.locator("[data-mode=normal]").click();
    await expect(page.getByRole("status")).toContainText("読み込み");
  } finally {
    release();
  }
  try {
    await expect(page.locator("#gameBar, #recover").first()).toBeVisible({ timeout: loadingTimeout });
    await expect(page.locator("#recover")).toHaveCount(0);
    await expect(page.locator("#gameBar")).toContainText("練習");
  } finally {
    await testInfo.attach("model-requests", {
      body: JSON.stringify({ requests, errors }, null, 2),
      contentType: "application/json",
    });
  }
  await expect(page.locator("#lessonText")).toContainText("脚力");
  await page.locator("#lessonSkip").click();
  await expect(page.locator("#view")).toBeVisible();
  await expect(page.locator("#drop")).toBeEnabled();
  expect(errors).toEqual([]);
});

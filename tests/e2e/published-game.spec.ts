import { expect, test } from "@playwright/test";

test("the home works before 3D loads and opens the first practice on the published route", async ({ page }) => {
  const url = process.env.PAGES_SMOKE_URL ?? "./";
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
  await expect(page.locator("#gameBar")).toContainText("練習");
  await expect(page.locator("#lessonText")).toContainText("脚力");
  await page.locator("#lessonSkip").click();
  await expect(page.locator("#view")).toBeVisible();
  await expect(page.locator("#drop")).toBeEnabled();
  expect(errors).toEqual([]);
});

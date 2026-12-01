import { chooseCondition } from "./experiment";
import { jumpAtRelease } from "./jump";
import { test, expect } from "@playwright/test";
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    try { if(!localStorage.getItem("elevator-jump:1:settings")) localStorage.setItem("elevator-jump:1:settings",JSON.stringify({tutorial:false})); } catch { /* storage-denied scenario */ }
  });
});

test(
  "ten consecutive sessions, then a three-passenger 103F maximum-force flight",
  { tag: "@repeated-play" },
  async ({ page }) => {
    test.setTimeout(220000);
    const modelRequests: string[] = [];
    page.on("request", (req) => {
      if (req.url().endsWith(".glb")) modelRequests.push(req.url());
    });
    await page.goto("./");
    await expect(page.locator("[data-mode=normal]")).toBeVisible();
    await page.locator("#settings").click();
    await page.locator("#quality").selectOption("low");
    await page.locator("#dismiss").click();
    await page.locator("[data-mode=experiment]").click();
    await expect(page.locator("#seed,#expLimit,#unlimited")).toHaveCount(0);
    await chooseCondition(page, "expFloor", "6 F");
    await page.locator("#saveExperiment").click();
    await page.locator("#force").fill("2243.38");
    for (let i = 0; i < 10; i++) {
      await jumpAtRelease(page);
      await page.locator("#skip").click();
      if (i === 0) {
        for (let extra = 0; extra < 3; extra++) {
          await expect(page.locator(".trial-title")).toContainText("失敗");
          await page.locator("#advance").click();
          await jumpAtRelease(page);
          await page.locator("#skip").click();
        }
      }
      await page.locator("#endExperiment").click();
      await expect(page.locator("#history")).toHaveText(
        i === 0 ? "挑戦履歴 (4)" : "挑戦履歴 (1)",
      );
      await page.locator("#again").click();
    }
    await page.locator("#editExperiment").click();
    await chooseCondition(page, "expFloor", "103 F");
    await chooseCondition(page, "expCount", "3");
    await page.locator("#saveExperiment").click();
    await page.locator("#force").fill("20394.32");
    await page.locator("#drop").click();
    await page.locator("#jump").tap();
    await expect(page.locator("#phase")).toHaveText("衝突を追跡中");
    await expect(page.locator("#skip")).toBeEnabled();
    await page.locator("#skip").click();
    await page.locator("#endExperiment").click();
    await page.locator("#history").click();
    await expect(page.locator("dialog")).toContainText("103 F");
    await expect(page.locator("dialog")).toContainText("20,394.32 kg");
    expect(new Set(modelRequests).size).toBe(4);
    expect(modelRequests).toHaveLength(4);
  },
);

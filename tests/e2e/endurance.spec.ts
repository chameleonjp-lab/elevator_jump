import { test, expect } from "@playwright/test";

test("ten consecutive sessions, then a three-passenger 103F maximum-force flight", async ({
  page,
}) => {
  test.setTimeout(220000);
  const modelRequests: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(".glb")) modelRequests.push(req.url());
  });
  await page.goto("./");
  await expect(page.locator("#start")).toHaveText("ゲームを開始");
  await page.locator("#settings").click();
  await page.locator("#quality").selectOption("low");
  await page.locator("#dismiss").click();
  await page.locator("[data-mode=experiment]").click();
  await page.locator("#editExperiment").click();
  await page.locator("#expFloor").fill("2");
  await page.locator("#expLimit").fill("1");
  await page.locator("#saveExperiment").click();
  await page.locator("#start").click();
  await page.locator("#force").fill("2243.38");
  for (let i = 0; i < 10; i++) {
    await page.evaluate(() => {
      document.getElementById("drop")!.click();
      document.getElementById("jump")!.click();
    });
    await page.locator("#skip").click();
    await page.locator("#advance").click();
    await expect(page.locator("#history")).toHaveText("挑戦履歴 (1)");
    await page.locator("#again").click();
  }
  await page.locator("#editExperiment").click();
  await page.locator("#expFloor").fill("103");
  await page.locator("#expCount").fill("3");
  await page.locator("#saveExperiment").click();
  await page.locator("#force").fill("20394.32");
  await page.locator("#drop").click();
  await page.locator("#jump").tap();
  await expect(page.locator("#phase")).toHaveText("衝突を追跡中");
  await expect(page.locator("#skip")).toBeEnabled();
  await page.locator("#skip").click();
  await page.locator("#advance").click();
  await page.locator("#history").click();
  await expect(page.locator("dialog")).toContainText("103 F");
  await expect(page.locator("dialog")).toContainText("20,394.32 kg");
  expect(new Set(modelRequests).size).toBe(4);
  expect(modelRequests).toHaveLength(4);
});

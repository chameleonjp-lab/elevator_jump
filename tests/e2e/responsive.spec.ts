import { expect, test } from "@playwright/test";

test("reframes the cabin and keeps the experiment usable on tablet rotation and desktop resize", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto("./");
  await expect(page.locator("#app")).toHaveAttribute("data-scene-ready", "true");
  await expect(page.locator("#view")).toBeVisible();
  await page.locator("[data-mode=experiment]").click();
  await page.locator("#saveExperiment").click();
  for (const [width, height] of [[768,1024],[1024,768],[1180,820],[1366,768],[1920,1080],[820,1180]]) {
    await page.setViewportSize({width,height});
    await expect.poll(async () => {
      const stage = (await page.locator("#stage").boundingBox())!;
      const panel = (await page.locator("#ui").boundingBox())!;
      const action = (await page.locator("#drop").boundingBox())!;
      const fits = action.y >= 0 && action.y + action.height <= height + 1 &&
        action.x >= 0 && action.x + action.width <= width + 1 && action.height >= 44;
      const framed = width > height
        ? stage.width === width && stage.height === height && panel.x >= width * .50 && panel.width >= 320
        : stage.width === width && stage.height >= height * .40 && panel.y >= stage.height - 1;
      return fits && framed;
    }, { message: width + " × " + height }).toBe(true);
  }
});

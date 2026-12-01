import { expect, test } from "@playwright/test";

test("practice is isolated, Back pauses, and enabling guidance again never gives a second practice", async ({
  page,
}) => {
  const clock = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time: clock });
  await page.goto("./");
  await page.locator("[data-mode=normal]").click();
  await expect(page.locator("#gameBar")).toContainText("練習");
  await expect(page.locator("#lessonText")).toContainText("脚力");
  await page.keyboard.press("Enter");
  await expect(page.locator("#lessonText")).toHaveText("落下を開始");
  await page.keyboard.press("Escape");
  await page.clock.pauseAt(new Date(+clock + 600000));
  await page.locator("#drop").evaluate((el: HTMLButtonElement) => el.click());
  await page.clock.runFor(32);
  await page.clock.fastForward(1100);
  await page.clock.fastForward(3500);
  for (let i = 0; i < 20 && !(await page.locator("#advance").count()); i++)
    await page.clock.fastForward(150);
  await expect(page.locator("#ui")).toContainText(
    "練習でした。次から本番です。",
  );
  await expect(page.locator("#gameBar .hearts")).toHaveText("♥♥♥");
  await page
    .locator("#advance")
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.locator("#gameBar")).not.toContainText("練習");
  await expect(page.locator("#gameBar")).toContainText("1/9");
  await page.evaluate(() => history.back());
  await expect(page.locator("#resume")).toBeVisible();
  await page
    .locator("#settings")
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.locator("#tutorial,#name")).toHaveCount(0);
  await page
    .locator("#dismiss")
    .evaluate((el: HTMLButtonElement) => el.click());
  await page
    .locator("#menuRetire")
    .evaluate((el: HTMLButtonElement) => el.click());
  await page
    .locator("#doRetire")
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.locator("#history")).toContainText("(0)");
  await page.locator("#home").evaluate((el: HTMLButtonElement) => el.click());
  await page.locator("#guide").evaluate((el: HTMLButtonElement) => el.click());
  await page
    .locator("#repeatTutorial")
    .evaluate((el: HTMLButtonElement) => el.click());
  await page
    .locator("#dismiss")
    .evaluate((el: HTMLButtonElement) => el.click());
  await page
    .locator("[data-mode=normal]")
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.locator("#lessonNext")).toBeVisible();
  await expect(page.locator("#gameBar")).not.toContainText("練習");
});

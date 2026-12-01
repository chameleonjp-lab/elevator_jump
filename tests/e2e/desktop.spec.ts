import { test, expect } from "@playwright/test";

test.use({
  hasTouch: false,
  isMobile: false,
  viewport: { width: 1366, height: 768 },
});
test("desktop mouse pause and resume keep Space assigned to the jump", async ({
  page,
}) => {
  const time = new Date("2030-01-01");
  await page.clock.install({ time });
  await page.goto("./");
  await page.locator("[data-mode=experiment]").click();
  await page.locator("#saveExperiment").click();
  await page.locator("#force").fill("1500");
  await page.clock.pauseAt(new Date(+time + 600000));
  await page.locator("#force").press("Enter");
  await page.clock.runFor(32);
  await page.clock.fastForward(1100);
  await page.locator("#pause").click();
  await page.locator("#resume").click();
  await expect(page.locator("#jump")).toBeFocused();
  await page.keyboard.down("Space");
  try {
    expect(await page.locator("#skip").isVisible()).toBe(true);
  } finally {
    await page.keyboard.up("Space");
  }
  await page.locator("#skip").evaluate((el: HTMLButtonElement) => el.click());
  for (let i = 0; i < 100 && !(await page.locator("#advance").count()); i++)
    await page.clock.fastForward(32);
  await expect(page.locator("#advance")).toBeVisible();
  await page.keyboard.press("r");
  await expect(page.locator("#seek")).toBeVisible();
  const timeline = page.locator("#seek");
  const belt = await page.locator(".playback .hud-bottom").boundingBox();
  expect((await timeline.boundingBox())!.width).toBeGreaterThan(belt!.width * 0.9);
  await timeline.focus();
  await page.keyboard.press("Space");
  await expect(timeline).toBeFocused();
  await expect(page.locator("#replayPlay")).toHaveText("再生");
  await page.keyboard.press("ArrowRight");
  expect(Number(await timeline.inputValue())).toBeGreaterThanOrEqual(120);
  const duration = await page.locator("#seek").getAttribute("max");
  const press = (id: string) =>
    page.locator(id).evaluate((el: HTMLButtonElement) => el.click());
  await press("#back");
  await press("#advance");
  await press("#pause");
  await press("#menuRetire");
  await press("#doRetire");
  await expect(page.locator("#again")).toBeVisible();
  await page.keyboard.press("r");
  await expect(page.locator("#seek")).toHaveAttribute("max", duration!);
  await press("#back");
  await expect(page.locator("#again")).toBeVisible();
});

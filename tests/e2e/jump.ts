import { expect, type Page } from "@playwright/test";

const controlledPages = new WeakSet<Page>();

// Release a real input at the displayed start of the fall, independent of
// GPU stalls. Resume normal time for flight, replay and subsequent controls.
export async function jumpAtRelease(page: Page) {
  const drop = page.locator("#drop");
  await expect(drop).toBeEnabled();
  if (!controlledPages.has(page)) {
    await page.clock.install();
    controlledPages.add(page);
  }
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(now + 60_000));
  try {
    await drop.evaluate((button: HTMLButtonElement) => button.click());
    await page.clock.runFor(16);
    const jump = page.locator("#jump");
    await expect(jump).toBeDisabled();
    await page.clock.fastForward(1000);
    await expect(jump).toBeVisible();
    await expect(jump).toBeEnabled();
    await jump.focus();
    await page.keyboard.press("Space");
    await expect(page.locator("#phase")).toHaveText("衝突を追跡中");
  } finally {
    await page.clock.resume();
  }
}

import { expect, test, type Page } from "@playwright/test";
import { chooseCondition } from "./experiment";
import { jumpAtReleaseAndSkip } from "./jump";
import { openPost } from "./share";

async function visibleShare(page: Page) {
  const button = page.getByRole("button", { name: "X シェア", exact: true });
  // Check before clicking: click() would scroll a hidden-below-the-fold button
  // into view and miss the visibility regression reported on the home screen.
  await expect(button).toBeVisible();
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect(button).toHaveCSS("color", "rgb(255, 255, 255)");
  const bounds = await button.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const color = getComputedStyle(element).backgroundColor;
    return {
      width: rect.width,
      height: rect.height,
      background: color.match(/\d+/g)?.slice(0, 3).map(Number) ?? [],
      hit: element.contains(document.elementFromPoint(
        rect.x + rect.width / 2, rect.y + rect.height / 2,
      )),
    };
  });
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  expect(bounds.background).toHaveLength(3);
  expect(bounds.background.every((channel) => channel <= 20)).toBe(true);
  expect(bounds.hit).toBe(true);
}

for (const viewport of [
  { width: 402, height: 700 },
  { width: 874, height: 402 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, isMobile: viewport.width < 1100, hasTouch: viewport.width < 1100 });
    test("home and results expose the X share action", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        localStorage.setItem("elevator-jump:1:settings", JSON.stringify({ tutorial: false }));
      });
      await page.goto("./");
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "home");
      await visibleShare(page);
      const homeText = await openPost(page);
      expect(homeText).toContain("エレベータージャンプ");
      expect(homeText).toContain("落下するかごの中。跳べるのは、一度だけ。");
      expect(homeText).not.toContain("試行回数");

      await page.locator("[data-mode=experiment]").click();
      await chooseCondition(page, "expFloor", "6 F");
      await page.locator("#saveExperiment").click();
      await jumpAtReleaseAndSkip(page);
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "attempt");
      await visibleShare(page);
      expect(await openPost(page)).toMatch(/(生還|失敗) · -?\d+ pt/);

      await page.locator("#endExperiment").click();
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "summary");
      await visibleShare(page);
      const resultText = await openPost(page);
      expect(resultText).toContain("実験");
      expect(resultText).toContain("試行回数 1");
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "summary");
    });
  });
}

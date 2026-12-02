import { expect, test, type Page } from "@playwright/test";
import { chooseCondition } from "./experiment";
import { openPost } from "./share";

async function visibleShare(page: Page) {
  const button = page.getByRole("button", { name: "Xにシェア", exact: true });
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
      const time = new Date("2030-01-01T00:00:00Z");
      await page.clock.install({ time });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        localStorage.setItem("elevator-jump:1:settings", JSON.stringify({ tutorial: false }));
      });
      await page.goto("./");
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "home");
      const [title, name, normal, hard, experiment, guide, share, ranking] = await page.evaluate(async () => {
        await document.fonts.ready;
        return [
          "h1", "#homeName", "[data-mode=normal]", "[data-mode=hard]",
          "[data-mode=experiment]", "#guide", "#postToX", "#ranking",
        ].map(selector => document.querySelector(selector)!.getBoundingClientRect().toJSON());
      });
      expect(title.bottom).toBeLessThanOrEqual(name.top);
      expect(name.bottom).toBeLessThanOrEqual(normal.top);
      expect(normal.bottom).toBeLessThanOrEqual(hard.top);
      expect(hard.bottom).toBeLessThanOrEqual(experiment.top);
      expect(experiment.top).toBe(guide.top);
      expect(experiment.right).toBeLessThan(guide.left);
      expect(experiment.width).toBeCloseTo(guide.width, 0);
      expect(guide.bottom).toBeLessThan(share.top);
      expect(share.top).toBe(ranking.top);
      expect(share.left).toBe(experiment.left);
      expect(ranking.left).toBeCloseTo(guide.left, 0);
      await expect(page.getByRole("link", { name: "ランキング" })).toBeInViewport({ ratio: 1 });
      await visibleShare(page);
      const homeText = await openPost(page);
      expect(homeText).toContain("エレベータージャンプ");
      expect(homeText).toContain("落下するかごの中。跳べるのは、一度だけ。");
      expect(homeText).not.toContain("試行回数");

      await page.locator("[data-mode=experiment]").click();
      await chooseCondition(page, "expFloor", "6 F");
      await page.locator("#saveExperiment").click();
      await expect(page.locator("#drop")).toBeEnabled();
      // Sharing needs a real result, but not a real-time jump window. A slow
      // software-rendered frame can trigger the game's five-second auto-pause.
      // Advance the same game with a controlled clock, as the result tests do.
      await page.clock.pauseAt(new Date(+time + 600_000));
      const press = (id: string) =>
        page.locator(id).evaluate((element: HTMLButtonElement) => element.click());
      await press("#drop");
      await page.clock.runFor(32);
      await page.clock.fastForward(1100);
      await expect(page.locator("#jump")).toBeEnabled();
      await press("#jump");
      await expect(page.locator("#skip")).toBeEnabled();
      await press("#skip");
      for (let frame = 0; frame < 160 && !(await page.locator("#advance").count()); frame++)
        await page.clock.fastForward(32);
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "attempt");
      await expect(page.getByRole("link", { name: "ランキング" })).toHaveCount(0);
      await expect(page.locator(".advice + .actions:has(#advance) + .stats")).toContainText("今回の怪我");
      await expect(page.locator("#advance")).toBeInViewport({ ratio: 1 });

      // On short screens the replay controls are reached by scrolling the result panel.
      const replay = page.locator("#watch");
      await replay.evaluate(button => button.scrollIntoView({ block: "center", behavior: "instant" }));
      await expect(replay).toBeInViewport({ ratio: 1 });
      await visibleShare(page);
      const replayBox = (await replay.boundingBox())!;
      const shareBox = (await page.locator("#postToX").boundingBox())!;
      expect(replayBox.y).toBeCloseTo(shareBox.y, 0);
      expect(replayBox.x + replayBox.width).toBeLessThan(shareBox.x);
      expect(await openPost(page)).toMatch(/(生還|失敗) · -?\d+ pt/);

      await page.locator("#endExperiment").click();
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "summary");
      await visibleShare(page);
      await expect(page.getByRole("link", { name: "ランキング" })).toBeInViewport({ ratio: 1 });
      const resultText = await openPost(page);
      expect(resultText).toContain("実験");
      expect(resultText).toContain("試行回数 1");
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "summary");
    });
  });
}

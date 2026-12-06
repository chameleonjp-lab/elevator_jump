import { expect, test, type Page } from "@playwright/test";
import { chooseCondition } from "./experiment";
import { jumpAtReleaseAndSkip } from "./jump";

async function openExperiment(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await page.locator("[data-mode=experiment]").click();
  await chooseCondition(page, "expFloor", "6 F");
  await page.locator("#saveExperiment").click();
  await expect(page.locator("#drop")).toBeEnabled();
}

test("keyboard activation respects the focused pause button and Escape in the force field", async ({ page }) => {
  await openExperiment(page);
  await page.locator("#pause").press("Enter");
  expect(await page.locator("#resume").isVisible()).toBe(true);
  await page.locator("#resume").press("Enter");
  await expect(page.locator("#app")).toHaveAttribute("data-screen", "prepare");
  await page.locator("#force").press("Escape");
  await expect(page.locator("#resume")).toBeVisible();
});

test("editing experiment settings preserves the pending force and slider", async ({ page }) => {
  await openExperiment(page);
  const force = page.locator("#force"), slider = page.locator("#forceRange");
  await force.fill("12345");
  const position = await slider.inputValue();
  await page.locator("#editExperiment").click();
  await chooseCondition(page, "expCount", "3");
  await page.locator("#saveExperiment").click();
  expect(await force.inputValue()).toBe("12,345");
  await expect(slider).toHaveValue(position);
  await expect(page.locator("#inline-expCount")).toContainText("3");
});

test("a touch player can replay the last attempt from the summary and return to the same game", async ({ page }) => {
  await openExperiment(page);
  await jumpAtReleaseAndSkip(page);
  await page.locator("#endExperiment").click();
  await expect(page.locator("#history")).toContainText("(1)");
  expect(await page.locator("#watch").isVisible()).toBe(true);
  await page.locator("#watch").tap();
  await expect(page.locator("#seek")).toBeVisible();
  await page.locator("#back").click();
  await expect(page.locator("#app")).toHaveAttribute("data-screen", "summary");
  await expect(page.locator("#history")).toContainText("(1)");
});

test("changing sound on the result screen also changes the spoken result", async ({ page }) => {
  await page.addInitScript(() => {
    const synth = Object.assign(new EventTarget(), {
      getVoices: () => [{ lang: "ja-JP", localService: true }],
      speak(line: SpeechSynthesisUtterance) {
        document.documentElement.dataset.spokenVolume = String(line.volume);
      },
      cancel() {},
    });
    Object.defineProperty(window, "speechSynthesis", { value: synth });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
  });
  await openExperiment(page);
  await jumpAtReleaseAndSkip(page);
  const speech = page.locator("#resultSpeech");
  await expect(speech).toBeVisible();
  await expect(speech).toBeEnabled();
  await page.locator("#pause").click();
  await page.locator("#settings").click();
  await page.locator("#sound").uncheck();
  await page.locator("#dismiss").click();
  await page.locator("#resume").click();
  expect(await speech.isDisabled()).toBe(true);
  await page.locator("#pause").click();
  await page.locator("#settings").click();
  await page.locator("#volume").fill("20");
  await page.locator("#sound").check();
  await page.locator("#dismiss").click();
  await page.locator("#resume").click();
  await speech.click();
  expect(Number(await page.locator("html").getAttribute("data-spoken-volume"))).toBeCloseTo(0.15);
});

test("blocked popups and unavailable share storage leave the result playable", async ({ page }) => {
  await openExperiment(page);
  await page.locator("#pause").click();
  await page.locator("#menuRetire").click();
  await page.locator("#doRetire").click();
  const gameUrl = page.url();
  await page.context().route("https://x.com/intent/**", route => route.fulfill({ body: "Composer" }));
  await page.evaluate(() => {
    window.open = () => null;
    Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true });
    history.replaceState = () => { throw new DOMException("", "DataCloneError"); };
    Object.defineProperty(window, "sessionStorage", { get() { throw new DOMException("", "SecurityError"); } });
  });
  await page.locator("#postToX").click();
  expect(page.url()).toBe(gameUrl);
  const fallback = page.locator(".result-image-dialog");
  await expect(fallback).toBeVisible();
  const composer = fallback.getByRole("link", { name: "Xの投稿画面を開く" });
  const intent = new URL((await composer.getAttribute("href"))!);
  expect(intent.origin).toBe("https://x.com");
  const text = intent.searchParams.get("text") ?? "";
  expect(text).toContain("#エレベータージャンプ");
  expect(text).toContain("https://chameleonjp-lab.github.io/elevator_jump/");
  await expect(composer).toHaveAttribute("target", "_blank");
  await expect(composer).toHaveAttribute("rel", "noopener noreferrer");
  await expect(fallback.getByRole("link", { name: "画像を保存" })).toHaveAttribute("download", "elevator-jump-result.png");
  await fallback.getByRole("button").click();
  await expect(page.locator("#history")).toContainText("(1)");
  await page.locator("#again").click();
  await expect(page.locator("#drop")).toBeEnabled();
});

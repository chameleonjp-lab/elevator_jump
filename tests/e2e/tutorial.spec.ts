import { openPost } from "./share";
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
  await expect(page.locator("#lessonText")).toContainText("落ち始めます");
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
  await expect(page.locator("#history")).toContainText("(1)");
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

test("Back during guidance resumes the same step and practice survives closing the blocked-share fallback and reloading", async ({ page }) => {
  const clock = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time: clock });
  await page.goto("./");
  await page.locator("[data-mode=normal]").click();
  await expect(page.locator("#lessonNext")).toBeVisible();
  await page.evaluate(() => history.back());
  await page.locator("#resume").click();
  await expect(page.locator("#lessonText")).toContainText("脚力");
  await page.locator("#lessonNext").click();
  await expect(page.locator("#lessonText")).toContainText("落ち始めます");
  await page.locator("#lessonNext").click();
  // Advance the warning on the game clock. Shader compilation on a busy runner
  // can otherwise trigger the intentional five-second background pause.
  await page.clock.pauseAt(new Date(+clock + 600000));
  // Observe the real worker before advancing virtual time through its pink window.
  await page.evaluate(() => {
    window.Worker = class extends Worker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        this.addEventListener("message", ({ data }) => {
          if (Array.isArray(data?.values) && data.values.includes(1))
            document.documentElement.dataset.survivalWindowReady = "true";
        });
      }
    };
  });
  await page.locator("#drop").press("Enter");
  await page.clock.runFor(32);
  await page.clock.fastForward(1100);
  await expect(page.locator("#lessonText")).toContainText("階数");
  const before = await page.locator("#floor").innerText();
  await page.clock.fastForward(3500);
  await expect(page.locator("#floor")).toHaveText(before);
  await expect(page.locator("#lessonText")).toContainText("階数");
  await expect(page.locator("html")).toHaveAttribute("data-survival-window-ready", "true");
  await page.keyboard.press("Enter");
  await page.clock.fastForward(3500);
  await expect(page.locator("#lessonText")).toContainText("ピンク");
  await page.keyboard.press("Enter");
  for (let i = 0; i < 24 && !(await page.locator("#advance").count()); i++)
    await page.clock.fastForward(500);
  await expect(page.locator("#lessonText")).toContainText("脚力");
  await page.clock.resume();
  await page.locator("#lessonNext").click();
  await expect(page.locator(".trial-title")).toContainText("0 pt");
  const resultUrl = page.url();
  expect(await openPost(page, true)).toContain("練習 · 失敗 · 0 pt");
  // The new fallback closes without leaving this history entry.
  expect(page.url()).toBe(resultUrl);
  await page.reload();
  await expect(page.locator("#app")).toHaveAttribute("data-screen", "attempt");
  await expect(page.locator("#gameBar")).toContainText("練習");
  await expect(page.locator(".trial-title")).toContainText("0 pt");
  await page.locator("#highlight").click();
  await expect(page.locator("#seek")).toBeVisible();
  await page.locator("#back").click();
  await page.locator("#advance").click();
  await expect(page.locator("#gameBar")).toContainText("1/9");
  await expect(page.locator("#gameBar")).not.toContainText("練習");
  await expect(page.locator(".hearts")).toHaveText("♥♥♥");
});

test("guidance explains what to do when the chosen force never turns the button pink", async ({ page }) => {
  // Practice replaces the force with a survivable one, so use the repeated
  // guidance path where the player's own force is kept.
  await page.addInitScript(() => {
    localStorage.setItem("elevator-jump:1:firstPractice", JSON.stringify("used"));
    localStorage.setItem(
      "elevator-jump:1:settings",
      JSON.stringify({ force: 200000, tutorial: true }),
    );
  });
  const clock = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time: clock });
  await page.goto("./");
  await page.locator("[data-mode=normal]").click();
  await expect(page.locator("#lessonText")).toContainText("脚力");
  await page.locator("#lessonNext").click();
  await expect(page.locator("#lessonText")).toContainText("落ち始めます");
  await page.locator("#lessonNext").click();
  await page.clock.pauseAt(new Date(+clock + 600000));
  await page.locator("#drop").press("Enter");
  await page.clock.runFor(32);
  await page.clock.fastForward(1100);
  await expect(page.locator("#lessonText")).toContainText("階数");
  await page.keyboard.press("Enter");
  for (let i = 0; i < 40; i++) {
    if ((await page.locator("#lessonText").count()) > 0) break;
    await page.clock.fastForward(250);
  }
  await expect(page.locator("#lessonText")).toContainText(
    "ピンクにならないかもしれません",
  );
  await expect(page.locator("#lessonText")).not.toContainText("未確認");
});

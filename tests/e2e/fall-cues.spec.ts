import japaneseFall from "../../src/i18n/fall/ja.json" with { type: "json" };
import { chooseCondition } from "./experiment";
import { openPost } from "./share";
import { test, expect, type Page } from "@playwright/test";
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    try { if(!localStorage.getItem("elevator-jump:1:settings")) localStorage.setItem("elevator-jump:1:settings",JSON.stringify({tutorial:false})); } catch { /* storage-denied scenario */ }
  });
});

async function prepare(page: Page, floor: number, kg: string, count = 1) {
  const time = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time });
  await page.goto("./");
  await expect(page.locator("[data-mode=normal]")).toBeVisible();
  await page.locator("#settings").click();
  await page.locator("#quality").selectOption("low");
  await page.locator("#dismiss").click();
  await page.locator("[data-mode=experiment]").click();
  await chooseCondition(page, "expFloor", floor + " F");
  await chooseCondition(page, "expCount", String(count));
  await page.locator("#saveExperiment").click();
  await page.locator("#force").fill(kg);
  await page.clock.pauseAt(new Date(+time + 600_000));
  await page.locator("#drop").evaluate((el: HTMLButtonElement) => el.click());
  await page.clock.runFor(16); // first painted live frame
}

test("one-second warning, blocked repeat input, timed opening and random fall dialogue and exterior flight", async ({
  page,
}, info) => {
  await prepare(page, 103, "3569");
  const speech = page.locator("#speech"),
    jump = page.locator("#jump");
  await expect(speech).toHaveText("エレベーター止まった...？?");
  await expect(jump).toBeDisabled();
  await page.keyboard.press("Space");
  await jump.dispatchEvent("pointerdown", {
    button: 0,
    pointerId: 2,
    isPrimary: true,
  });
  await jump.dispatchEvent("pointerup", { pointerId: 2, isPrimary: true });
  await page.clock.fastForward(960);
  await expect(jump).toBeDisabled();
  await expect(page.locator("#floor")).toHaveText("103 F");
  await expect(page.locator(".floor-display")).not.toHaveClass(/falling/);
  await page.locator("#pause").evaluate((el: HTMLButtonElement) => el.click());
  await page.clock.fastForward(2000);
  await page.locator("#resume").evaluate((el: HTMLButtonElement) => el.click());
  await page.clock.fastForward(80);
  await expect(jump).toBeEnabled();
  const opening = await speech.textContent();
  expect(japaneseFall.opening).toContain(opening);
  await expect(page.locator(".floor-display")).toHaveClass(/falling/);
  const box = (await jump.boundingBox())!;
  expect(
    Math.abs(box.x + box.width / 2 - page.viewportSize()!.width / 2),
  ).toBeLessThan(2);
  expect(box.height).toBeGreaterThanOrEqual(60);
  await expect(speech).toHaveAttribute("data-shape", "round");
  await page.clock.fastForward(2850);
  await expect(speech).toHaveText(opening!);
  await expect(page.locator(".floor-display")).toHaveClass(/falling/);
  await page.clock.fastForward(250);
  await expect(page.locator(".floor-display")).not.toHaveClass(/falling/);
  await expect(speech).toHaveAttribute("data-line", "fallRemark");
  const remark = await speech.textContent();
  expect(remark).toBeTruthy();
  expect(remark).not.toBe(opening);
  await page.clock.fastForward(1950);
  await expect(speech).toHaveText(remark!);
  await page.keyboard.press("Space");
  await expect(speech).toHaveText("そりゃっ！");
  const jumpSize = await speech.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(jumpSize).toBeGreaterThanOrEqual(18);
  await page.keyboard.press("Space");
  await page.clock.fastForward(200);
  await expect(page.locator("#altitude")).toBeVisible();
  await expect(page.locator("#altitude strong")).toHaveText(/[\d,.]+ m/);
  await page.screenshot({ path: info.outputPath("outside.png") });
  await page.setViewportSize({ width: 320, height: 568 });
  const left = (await page.locator(".floor-display").boundingBox())!;
  const center = (await page.locator("#altitude").boundingBox())!;
  const right = (await page.locator("#pause").boundingBox())!;
  expect(left.x + left.width).toBeLessThan(center.x);
  expect(center.x + center.width).toBeLessThan(right.x);
  await page.clock.fastForward(1200);
  await expect(speech).toBeHidden();
  await page.clock.fastForward(2400);
  await expect(page.locator("#altitude")).toBeVisible();
  await expect(page.locator(".floor-display")).not.toHaveClass(/falling/);
  for (let i = 0; i < 8 && !(await page.locator("#watch").isVisible()); i++)
    await page.clock.fastForward(1300);
  await expect(page.locator("#watch")).toBeVisible();
  await expect(page.locator("#ui")).toContainText("天井突破");
  await page.locator("#watch").evaluate((el: HTMLButtonElement) => el.click());
  await page.clock.fastForward(1200);
  await expect(speech).toHaveText(opening!);
  await page.clock.fastForward(2000);
  await expect(speech).toHaveText(remark!);
  await expect(speech).toHaveAttribute("data-line", "fallRemark");
});

test("a long fall shows one remark every three playing seconds and pauses the countdown", async ({ page }) => {
  await prepare(page, 200, "0");
  const speech = page.locator("#speech");
  await page.clock.fastForward(1100); // Finish the warning without consuming the playable fall.
  const opening = await speech.textContent();
  expect(japaneseFall.opening).toContain(opening);
  const seen = new Set([opening]);
  for (let i = 0; i < 3; i++) {
    const current = await speech.textContent();
    await page.clock.fastForward(2800);
    await expect(speech).toHaveText(current!);
    if (i === 1) {
      await page.locator("#pause").evaluate((el: HTMLButtonElement) => el.click());
      await page.clock.fastForward(4000);
      await expect(speech).toHaveText(current!);
      await page.locator("#resume").evaluate((el: HTMLButtonElement) => el.click());
    }
    await page.clock.fastForward(240);
    await expect(speech).toHaveAttribute("data-line", "fallRemark");
    await expect(speech).not.toHaveText(current!);
    seen.add(await speech.textContent());
  }
  expect(seen.size).toBe(4);
});

for (const kg of ["0", "20394"]) {
  test(
     "unreachable strength stays unlit with " + kg + " kg",
    async ({ page }, info) => {
      const reduceMotion = kg === "20394";
      await page.emulateMedia({
        reducedMotion: reduceMotion ? "reduce" : "no-preference",
      });
      await prepare(page, 6, kg);
      // Simulate a slow render that would consume the entire 6F fall.
      await page.clock.fastForward(kg === "0" ? 1000 : 3100);
      const jump = page.locator("#jump");
      await expect(page.locator("#floor")).toHaveText("6 F");
      await expect(jump).toBeEnabled();
      await expect(page.locator("#floor")).toHaveCSS(
        "color",
        "rgb(214, 250, 118)",
      );
      await page.clock.fastForward(1680);
      await expect(page.locator("#floor")).toHaveText("2 F");
      await expect(page.locator("#floor")).toHaveCSS(
        "color",
        "rgb(255, 216, 74)",
      );
      await expect(jump).toBeEnabled();
      await expect(jump).not.toHaveClass(/survival-time/);
      await expect(page.locator("#phase")).toHaveText("落下中");
      await page.screenshot({ path: info.outputPath("pink.png") });
      await page.clock.fastForward(100);
      await expect(jump).toBeHidden();
      await expect(page.locator("#floor")).toHaveText("1 F");
      await expect(page.locator("#floor")).toHaveCSS(
        "color",
        "rgb(255, 115, 123)",
      );
      await expect(page.locator("#app")).toHaveCSS("transform", "none");
      const view = page.locator("#view");
      const transform = await view.evaluate(
        (el) => getComputedStyle(el).transform,
      );
      if (reduceMotion) expect(transform).toBe("none");
      else expect(transform).not.toBe("none");
      await page.clock.fastForward(600);
      await expect(view).toHaveCSS("transform", "none");
    },
  );
}

test("tunes whole kilograms with the slider and edits experiment conditions in place", async ({ page }) => {
  await page.goto("./");
  await page.locator("[data-mode=experiment]").click();
  await page.locator("#saveExperiment").click();
  const range = page.locator("#forceRange");
  await range.fill("100");
  await expect(page.locator("#force")).toHaveValue("20,394");
  await chooseCondition(page, "inline-expFloor", "32 F");
  await chooseCondition(page, "inline-expCount", "3");
  await expect(page.locator(".stats")).toContainText("×1.4");
  await expect(page.locator("#force")).toHaveValue("20,394");
  await expect(page.locator("[data-delta], .previous")).toHaveCount(0);
  await range.fill("0");
  await expect(page.locator("#force")).toHaveValue("0");
});

for (const skip of [false, true]) {
  test(
    "three riders finish the stalled 30-floor trial " +
      (skip ? "with skip" : "naturally"),
    async ({ page }) => {
      // Recreate the passenger draw without changing game code or UUID generation.
      await page.addInitScript(() => {
        const random = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = (array) => {
          if (array instanceof Uint32Array && array.length === 1) {
            array[0] = 13;
          } else {
            random(array);
          }
          return array;
        };
      });
      await prepare(page, 30, "3441", 3);
      await page.clock.fastForward(1010);
      await page.clock.fastForward(2992); // jump on physics tick 359
      await page.keyboard.press("Space");
      await expect(page.locator("#phase")).toHaveText("衝突を追跡中");
      if (skip)
        await page
          .locator("#skip")
          .evaluate((el: HTMLButtonElement) => el.click());
      for (
        let step = 0;
        step < 15 && !(await page.locator("#watch").isVisible());
        step++
      )
        await page.clock.fastForward(skip ? 32 : 750);
      await expect(page.locator(".trial-title")).toContainText("生還");
      await expect(page.locator(".trial-title")).toContainText("350 pt");
      await expect(page.locator(".sheet > .stats")).toContainText("今回の怪我 (−350 pt)");
    },
  );
}

for (const [seed, occupants, factor, atGround] of [
  [0, 2, "×1.2", false],
  [1, 3, "×1.4", true],
] as const) {
  test(`hard starts at 15F and follows the displayed fall speed with ${occupants} riders`, async ({
    page,
  }) => {
    await page.addInitScript((seed) => {
      const original = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = (array) => {
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = seed;
          return array;
        }
        return original(array);
      };
    }, seed);
    const time = new Date("2030-01-01T00:00:00Z");
    await page.clock.install({ time });
    await page.goto("./");
    await expect(page.locator("[data-mode=normal]")).toBeVisible();
    await page.locator("#settings").click();
    await page.locator("#quality").selectOption("low");
    await page.locator("#dismiss").click();
    await page.locator("[data-mode=hard]").click();
  await page.locator("#startHard").click();
    const stat = (label: string) =>
      page
        .locator(".stats .fact")
        .filter({ has: page.getByText(label, { exact: true }) })
        .locator("strong");
    await expect(stat("落下速度 · 1人乗りより速い")).toHaveText(factor);
    await expect(page.locator(".stats")).toContainText("15 F");
    await expect(page.locator("#drop")).toBeEnabled();
    await page.clock.pauseAt(new Date(+time + 600_000));
    await page.locator("#drop").evaluate((el: HTMLButtonElement) => el.click());
    await page.clock.runFor(16);
    await page.clock.fastForward(1010);
    await expect(page.locator("#jump")).toBeEnabled();
    await page.clock.fastForward(2370);
    if (atGround) {
      await expect(page.locator("#floor")).toHaveText("1 F");
      await expect(page.locator("#jump")).toBeHidden();
    } else {
      await expect(page.locator("#floor")).toHaveText("2 F");
      await expect(page.locator("#jump")).toBeEnabled();
    }
  });
}

test("hard 35F blanks both the floor and its progress bar for floors 20 through 16", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint32Array && array.length === 1) array[0] = 0;
      else original(array);
      return array;
    };
  });
  const time = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time });
  await page.goto("./");
  await page.locator("#settings").click();
  await page.locator("#quality").selectOption("low");
  await page.locator("#dismiss").click();
  await page.locator("[data-mode=hard]").click();
  await page.locator("#startHard").click();
  await page.locator("#force").fill("1947");
  await page.clock.pauseAt(new Date(+time + 600_000));
  const press = (id: string) =>
    page.locator(id).evaluate((el: HTMLButtonElement) => el.click());
  const drop = async () => {
    await expect(page.locator("#drop")).toBeEnabled();
    await press("#drop");
    await page.clock.runFor(16);
    await page.clock.fastForward(1010);
    await expect(page.locator("#jump")).toBeEnabled();
  };
  await drop();
  await page.clock.fastForward(2401); // Mild injury on tick 288, before the passenger releases the rail.
  await page.keyboard.press("Space");
  await press("#skip");
  for (let i = 0; i < 50 && !(await page.locator("#advance").isVisible()); i++)
    await page.clock.fastForward(32);
  await expect(page.locator(".trial-title")).toContainText("665 pt");
  await expect(page.locator(".sheet > .stats")).toContainText("今回の怪我 (−35 pt)");
  await press("#advance");
  await expect(page.getByText("無傷", { exact: true })).toBeVisible();
  await expect(page.locator(".stats")).toContainText("35 F");
  await drop();
  const number = page.locator("#floor"),
    bar = page.locator(".floor-track");
  let elapsed = 0;
  for (const floor of [21, 20, 19, 18, 17, 16, 15, 14, 10, 2]) {
    const ms = Math.round(
      1000 * Math.sqrt((2 * (35 - floor + 0.5) * 3) / (9.81*1.2**2)),
    );
    await page.clock.fastForward(ms - elapsed);
    elapsed = ms;
    await expect(number).toHaveText(floor + " F");
    if (floor <= 20 && floor >= 16) {
      await expect(number).toBeHidden();
      await expect(bar).toBeHidden();
      await expect(page.locator("#jump")).toBeEnabled();
      if (floor === 18)
        await page.screenshot({ path: info.outputPath("power-cut.png") });
    } else {
      await expect(number).toBeVisible();
      await expect(bar).toBeVisible();
    }
  }

  await page.clock.fastForward(300);
  await press("#skip");
  for (let i = 0; i < 50 && !(await page.locator("#watch").isVisible()); i++)
    await page.clock.fastForward(32);
  const resultUrl = page.url();
  await openPost(page, true);
  expect(page.url()).toBe(resultUrl);
  await page.evaluate(() => {
    const state = history.state;
    const key = state.elevatorShare.tabKey;
    const saved = key ? JSON.parse(sessionStorage.getItem(key)!) : state.elevatorShare;
    delete saved.power.blankStarts;
    saved.power.lowestBlankFloor = 13; // Previous release, same 35F trial.
    if (key) sessionStorage.setItem(key, JSON.stringify(saved));
    else history.replaceState(state, "");
  });
  await page.clock.resume();
  await page.reload();
  await page.locator("#watch").click();
  for (const [floor, caption] of [[18, ""], [15, "15 F"]] as const) {
    const tick = Math.round(120 * Math.sqrt(2 * (35 - floor + 0.5) * 3 / (9.81 * 1.2 ** 2)));
    await page.locator("#seek").fill(String(tick));
    const text = await page.locator("#picture").evaluate((button: HTMLButtonElement) => {
      // Read the caption drawn on the replay card, including a deliberately empty one.
      const labels: string[] = [];
      const ctx = CanvasRenderingContext2D.prototype;
      const draw = ctx.fillText;
      try {
        ctx.fillText = function (...args) {
          if (this.canvas.width === 1200) labels.push(args[0]);
          draw.apply(this, args);
        };
        button.click();
      } finally {
        ctx.fillText = draw;
      }
      return labels.at(-1);
    });
    expect(text).toBe(caption);
    await press("#dismiss");
  }
});

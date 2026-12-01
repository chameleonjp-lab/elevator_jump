import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("elevator-jump:1:settings", JSON.stringify({ tutorial: false, sound: false }));
  });
  await page.goto("./");
  await page.locator("[data-mode=normal]").click();
  await expect(page.locator("#drop")).toBeEnabled();
});

test("rapid repeated touches keep changing strength without starting a fall", async ({ page }) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const slider = page.locator("#forceRange");
  const bounds = (await slider.boundingBox())!;
  let previous = await slider.inputValue();
  // Each touch stays within the old 32px / 350ms double-tap suppression area.
  // Exercise native input rather than setting the value or dispatching input.
  for (const offset of [-9, 9, -7, 7, -5, 5]) {
    await page.touchscreen.tap(bounds.x + bounds.width / 2 + offset, bounds.y + bounds.height / 2);
    const value = await slider.inputValue();
    expect(value, "every short, deliberate adjustment must update the slider").not.toBe(previous);
    await expect(page.locator("#app")).toHaveAttribute("data-screen", "prepare");
    previous = value;
    await page.clock.runFor(45);
  }
});

test("repeated finger drags, including a long hold, leave the strength slider usable", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "WebKit automation supports native taps but not finger drags");
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const slider = page.locator("#forceRange");
  await slider.fill("50");
  const bounds = (await slider.boundingBox())!;
  const middle = bounds.x + bounds.width / 2;
  let previousX = middle;
  const y = bounds.y + bounds.height / 2;
  const touch = await page.context().newCDPSession(page);
  try {
    for (const [index, offset] of [24, -18, 20, -16].entries()) {
      const start = Number(await slider.inputValue());
      const targetX = middle + offset;
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: previousX, y }] });
      if (!index) await page.clock.runFor(650);
      for (const progress of [.25, .5, .75, 1]) {
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x: previousX + (targetX - previousX) * progress, y }],
        });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      const changed = Number(await slider.inputValue()) - start;
      expect(changed * Math.sign(targetX - previousX), "the thumb follows each new drag direction").toBeGreaterThan(1);
      previousX = targetX;
      await expect(page.locator("#app")).toHaveAttribute("data-screen", "prepare");
      await page.clock.runFor(45);
    }
  } finally {
    await touch.detach();
  }
});

test("the start button is separated from the strength touch area at phone sizes", async ({ page }) => {
  for (const [width, height] of [[402, 700], [700, 402], [844, 390]]) {
    await page.setViewportSize({ width, height });
    const slider = (await page.locator("#forceRange").boundingBox())!;
    const start = (await page.locator("#drop").boundingBox())!;
    expect(slider.height).toBeGreaterThanOrEqual(44);
    expect(start.y - (slider.y + slider.height), `${width}x${height} clear space below the slider`).toBeGreaterThanOrEqual(12);
    expect(start.y + start.height).toBeLessThanOrEqual(height);
  }
});

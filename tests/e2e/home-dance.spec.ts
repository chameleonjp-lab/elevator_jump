import { expect, test, type Page } from "@playwright/test";

async function openHome(page: Page, reducedMotion: "reduce" | "no-preference") {
  await page.emulateMedia({ reducedMotion });
  await page.addInitScript(() => {
    if (!localStorage.getItem("elevator-jump:1:settings"))
      localStorage.setItem("elevator-jump:1:settings", JSON.stringify({
        tutorial: false, quality: "low", lang: "ja",
      }));
  });
  await page.route("**/rest/v1/rpc/**", route => route.abort());
  const time = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time });
  await page.goto("./");
  await expect(page.locator("#app")).toHaveAttribute("data-scene-ready", "true");
  await page.evaluate(() => document.fonts.ready);
  await page.clock.pauseAt(new Date(+time + 60000));
  await page.clock.runFor(64);
}

async function visibleDance(page: Page) {
  const controls = (await page.locator(".home-content").boundingBox())!;
  const viewport = page.viewportSize()!;
  // Inspect the visible rider area, excluding the navigation and mode buttons.
  const clip = viewport.width > viewport.height
    ? { x: 0, y: 64, width: Math.floor(controls.x - 8), height: viewport.height - 72 }
    : { x: 0, y: 64, width: viewport.width, height: Math.floor(controls.y - 72) };
  expect(clip.width).toBeGreaterThan(100);
  expect(clip.height).toBeGreaterThan(100);
  // Use document coordinates for the crop in both browser engines.
  return page.screenshot({ fullPage: true, clip });
}

async function sameVisiblePixels(page: Page, before: Buffer, after: Buffer) {
  if (before.equals(after)) return true;
  return page.evaluate(async ({ before, after }) => {
    async function readPixels(encoded: string) {
      const image = new Image();
      image.src = "data:image/png;base64," + encoded;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    }
    const [a, b] = await Promise.all([readPixels(before), readPixels(after)]);
    if (a.width !== b.width || a.height !== b.height) return false;
    // Chromium can round the composited background by one channel level even
    // when no WebGL draw occurred. Every pixel must otherwise remain the same.
    return a.data.every((channel, i) => Math.abs(channel - b.data[i]) <= 1);
  }, { before: before.toString("base64"), after: after.toString("base64") });
}

async function expectDanceToMove(page: Page) {
  const before = await visibleDance(page);
  await page.clock.runFor(240);
  expect(await sameVisiblePixels(page, before, await visibleDance(page))).toBe(false);
}

test("home dance keeps moving after rotation, closing settings and returning home", async ({ page }) => {
  await openHome(page, "no-preference");
  await expect(page.locator("#homeDance")).toHaveAttribute("aria-pressed", "true");
  await expectDanceToMove(page);
  await page.locator("#settings").click();
  await page.locator("#dismiss").click();
  await expectDanceToMove(page);

  await page.setViewportSize({ width: 700, height: 402 });
  await page.clock.runFor(64);
  await expectDanceToMove(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  });
  const hidden = await visibleDance(page);
  await page.clock.runFor(240);
  expect(await sameVisiblePixels(page, hidden, await visibleDance(page))).toBe(true);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectDanceToMove(page);

  await page.locator("[data-mode=normal]").click();
  await page.locator("#pause").click();
  await page.locator("#menuRetire").click();
  await page.locator("#doRetire").click();
  await page.locator("#home").click();
  await expect(page.locator("#app")).toHaveAttribute("data-screen", "home");
  await page.clock.runFor(64);
  await expectDanceToMove(page);
});

test("reduced motion can explicitly play the home dance and keeps the chosen state", async ({ page }) => {
  await openHome(page, "reduce");
  const toggle = page.locator("#homeDance");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const initial = await visibleDance(page);
  await page.clock.runFor(240);
  expect(await sameVisiblePixels(page, initial, await visibleDance(page))).toBe(true);

  // Until the player chooses, the home follows changes to the device setting.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expectDanceToMove(page);

  // Stopping preserves the current pose instead of jumping to the first frame.
  const stopped = await visibleDance(page);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.clock.runFor(240);
  expect(await sameVisiblePixels(page, stopped, await visibleDance(page))).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");

  await toggle.click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator("#app")).toHaveAttribute("data-scene-ready", "true");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(64);
  await expectDanceToMove(page);
});

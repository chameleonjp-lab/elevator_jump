import { chooseCondition } from "./experiment";
import { openPost } from "./share";
import { jumpAtReleaseAndSkip } from "./jump";
import { test, expect, type Page } from "@playwright/test";
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    try { if(!localStorage.getItem("elevator-jump:1:settings")) localStorage.setItem("elevator-jump:1:settings",JSON.stringify({tutorial:false})); } catch { /* storage-denied scenario */ }
  });
});
async function home(page: Page) {
  await page.goto("./");
  await expect(page.locator("[data-mode=normal]")).toBeVisible();
  // Software rendering and the hardware tests use the identical simulation.
}
async function lab(page: Page) {
  await page.locator('[data-mode="experiment"]').click();
  await chooseCondition(page, "expFloor", "6 F");
  await page.locator("#saveExperiment").click();
}
test("experiment validation, jump, replay, result image, rematch", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await home(page);
  await page.locator('[data-mode="experiment"]').click();
  await page.locator("#expFloor").click();
  const wheel = page.getByRole("listbox");
  await expect(wheel.getByRole("option")).toHaveCount(295);
  await wheel.press("End");
  await wheel.press("Enter");
  await expect(page.locator("#expFloor")).toHaveText("300 F");
  await chooseCondition(page, "initial", "軽傷");
  await expect(page.locator("#initial")).toHaveText("軽傷");
  await chooseCondition(page, "initial", "無傷");
  await chooseCondition(page, "carry", "オン");
  await chooseCondition(page, "expFloor", "6 F");
  await chooseCondition(page, "expCount", "3");
  await page.locator("#saveExperiment").click();
  await expect(page.locator("#force")).toHaveValue("459");
  await page.locator("#force").fill("1224");
  await expect(page.locator("#effective")).toBeHidden();
  await jumpAtReleaseAndSkip(page);
  await expect(page.locator("#watch")).toBeVisible();
  const points = await page.locator(".trial-title").innerText();
  await page.locator("#watch").click();
  await page.locator('[data-speed="0.1"]').click();
  await expect(page.locator('[data-speed="0.1"]')).toHaveAttribute("aria-pressed","true");
  await page.locator("#camera").click();
  await page.locator("#seek").fill("0");
  await page.locator("#back").click();
  await expect(page.locator(".trial-title")).toHaveText(
    points.replace(/\n/g, ""),
  );
  await page.locator("#endExperiment").click();
  await expect(page.getByRole("heading", { name: "実験完了" })).toBeVisible();
  await expect(page.locator("#rankList")).toHaveCount(0);
  expect(await openPost(page)).toContain("実験");
  await expect(page.locator("dialog")).not.toBeVisible();
  await page.locator("#again").click();
  await expect(page.locator("#drop")).toBeVisible();
  expect(errors).toEqual([]);
});
test("short portrait and landscape, portrait rotation, manual resume and retirement", async ({
  page,
}) => {
  const time = new Date("2030-01-01");
  await page.clock.install({ time });
  await home(page);
  await page.locator('[data-mode="hard"]').click();
  await page.locator("#startHard").click();
  await page.locator("#drop").waitFor();
  await page.clock.pauseAt(new Date(+time + 600000));
  await page.locator("#drop").click();
  await page.clock.runFor(32);
  const inside = async (id: string) => {
    const b = await page.locator(id).boundingBox(),
      vp = page.viewportSize()!;
    expect(b).toBeTruthy();
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.y).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(vp.width + 1);
    expect(b!.y + b!.height).toBeLessThanOrEqual(vp.height + 1);
  };
  await inside("#floor");
  await inside("#pause");
  await page.setViewportSize({ width: 700, height: 402 });
  await page.evaluate(() =>
    window.dispatchEvent(new Event("orientationchange")),
  );
  await expect(page.locator("#resume")).toBeVisible();
  const floor = await page.locator("#floor").innerText();
  await page.clock.fastForward(1500);
  expect(await page.locator("#floor").innerText()).toBe(floor);
  await page.locator("#resume").click();
  await inside("#floor");
  await inside("#pause");
  await page.clock.fastForward(1100);
  await expect(page.locator("#jump")).toBeEnabled();
  await expect(page.locator("#jump")).toBeFocused();
  await page.locator("#pause").click();
  await page.locator("#resume").click();
  await expect(page.locator("#jump")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("#skip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#resume")).toBeVisible();
  await page.locator("#menuRetire").click();
  await page.locator("#doRetire").click();
  await page.clock.resume();
  await expect(page.locator("#home")).toBeVisible();
  await expect(page.locator("#history")).toHaveText("挑戦履歴 (1)");
  await expect(page.locator("#rankPreview,#showTop")).toHaveCount(0);
});
test("home keeps the optional name across language changes and reloads and allows a guest to play", async ({
  page,
}) => {
  await home(page);
  await expect(page.locator("#language")).toHaveText("🌏language");
  const name = page.getByRole("textbox", { name: "名前(任意)", exact: true });
  await expect(name).toHaveAttribute("placeholder", "名前(任意)");
  const player = 'うちゃ "<&>';
  await name.fill(player);
  await expect(page.locator("#ranking")).toHaveAttribute("href",
    "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=elevator_jump&difficulty=normal");
  await page.locator("#language").click();
  await page.locator('[data-lang="en"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.locator("#settings").click();
  await page.locator("#sound").uncheck();
  await page.locator("#quality").selectOption("low");
  await page.locator("#dismiss").click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.locator("#settings").click();
  await expect(page.locator("#sound")).not.toBeChecked();
  await expect(page.locator("#quality")).toHaveValue("low");
  await page.locator("#dismiss").click();
  await expect(page.locator("#homeName")).toHaveValue(player);
  await page.locator("#homeName").fill("");
  await expect(page.locator("#ranking")).toBeVisible();
  await expect(page.locator("#rankList")).toHaveCount(0);
  await page.locator("[data-mode=normal]").click();
  await page.locator("#pause").click();
  await page.locator("#menuRetire").click();
  await page.locator("#doRetire").click();
  await expect(page.locator("#again")).toBeVisible();
  await expect(page.locator("#history")).toContainText("(1)");
});
test("storage denied, visibility pause and result without jump", async ({
  page,
}) => {
  const time = new Date("2030-01-01T00:00:00Z");
  await page.clock.install({ time });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw Error("disabled");
      },
    });
  });
  await home(page);
  await lab(page);
  await page.locator("#drop").click();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator("#resume")).toBeVisible();
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.pauseAt(new Date(+time + 600_000));
  await page.locator("#resume").click();
  // Let the real no-input physics finish; slow software-rendered frames can
  // otherwise trigger the intentional five-second app background pause again.
  for (let frame = 0; frame < 30 && !(await page.locator("#watch").count()); frame++)
    await page.clock.fastForward(500);
  await expect(page.locator("#watch")).toBeVisible();
  await expect(page.locator("#ui")).toContainText("有効なジャンプなし");
  await page.locator("#endExperiment").click();
  await expect(page.locator("#home")).toBeVisible();
});
test("model load failure recovers from the title without registering a run", async ({
  page,
}) => {
  let first = true;
  await page.route("**/models/cabin.glb", async (route) => {
    if (first) {
      first = false;
      await route.abort("failed");
    } else await route.continue();
  });
  await page.goto("./");
  await expect(page.locator("#recover")).toBeVisible();
  await page.locator("#recover").click();
  await expect(page.locator("#recover")).toHaveCount(0);
  await expect(page.locator("[data-mode=normal]")).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter(
        (k) => k.includes("last:") || k.includes("pending:"),
      ),
    ),
  ).toEqual([]);
});

for (const [width, height] of [
  [402, 700],
  [700, 402],
  [852, 320],
  [320, 568],
]) {
  test(
    "every control is reachable without document scrolling at " + width + "x" + height,
    async ({ page }) => {
      const time = new Date("2030-01-01");
      await page.clock.install({ time });
      await page.setViewportSize({ width, height });
      await home(page);
      async function fit(screen: string) {
        const bad = await page.evaluate(() => {
          const d = document.querySelector<HTMLDialogElement>("dialog[open]");
          const root = d ?? document.body;
          const items: string[] = [];
          if (
            document.documentElement.scrollHeight > innerHeight + 1 ||
            Math.abs(scrollY) > 1
          )
            items.push("document height");
          if (
            root.scrollWidth > innerWidth + 1 ||
            (d && d.scrollWidth > d.clientWidth + 1)
          )
            items.push("panel size");
          for (const el of root.querySelectorAll<HTMLElement>(
            "button,select,input,a,textarea,summary",
          )) {
            if (el.closest("#ui,dialog")) el.scrollIntoView({block:"nearest",inline:"nearest"});
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            if (
              r.top < -1 ||
              r.left < -1 ||
              r.right > innerWidth + 1 ||
              r.bottom > innerHeight + 1
            )
              items.push(el.id || el.textContent!);
          }
          return items;
        });
        expect(bad, screen).toEqual([]);
      }
      await fit("home");
      for (const id of ["language", "guide", "settings"]) {
        await page.locator("#" + id).click();
        await fit(id);
        await page.locator("#dismiss").click();
      }
      await page.locator("[data-mode=experiment]").click();
      await fit("experiment settings");
      await chooseCondition(page, "expFloor", "103 F");
      await chooseCondition(page, "expCount", "3");
      await page.locator("#saveExperiment").click();
      await fit("prepare");
      // Measure and operate the live controls before the simulation can remove them.
      await page.clock.pauseAt(new Date(+time + 600_000));
      await page.locator("#drop").click();
      await page.clock.runFor(32);
      await page.clock.fastForward(1100);
      await fit("live");
      await page.locator("#jump").click();
      await page.locator("#skip").click();
      await page.clock.resume();
      await page.locator("#watch").waitFor();
      await fit("attempt");
      await page.locator("#watch").click();
      await fit("replay");
      await page.locator("#back").click();
      await page.locator("#endExperiment").click();
      await fit("summary");
      await page.locator("#history").click();
      await fit("history");
    },
  );
}

import { test, expect, type Page } from "@playwright/test";
async function home(page: Page) {
  await page.goto("./");
  await expect(page.locator("#start")).toHaveText("ゲームを開始");
  // Software rendering and the hardware tests use the identical simulation.
}
async function lab(page: Page, limit = 1) {
  await page.locator('[data-mode="experiment"]').click();
  await page.locator("#editExperiment").click();
  await page.locator("#expFloor").fill("2");
  await page.locator("#expLimit").fill(String(limit));
  await page.locator("#saveExperiment").click();
  await page.locator("#start").click();
}
test("experiment validation, jump, replay, result image, rematch", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await home(page);
  await page.locator('[data-mode="experiment"]').click();
  await page.locator("#editExperiment").click();
  await page.locator("#expFloor").fill("301");
  await page.locator("#saveExperiment").click();
  await expect(page.locator("#expError")).toBeVisible();
  await page.locator("#expFloor").fill("2");
  await page.locator("#expCount").fill("3");
  await page.locator("#expLimit").fill("1");
  await page.locator("#saveExperiment").click();
  await page.locator("#start").click();
  await expect(page.locator("#force")).toHaveValue("458.87");
  await page.locator("#force").fill("1223.66");
  await expect(page.locator("#effective")).toContainText("1,223.66 kg");
  // Exercise the two controls in the same browser task. A round trip to the
  // test runner can outlast the entire two-floor drop on a busy machine.
  await page.evaluate(() => {
    document.getElementById("drop")!.click();
    document.getElementById("jump")!.click();
  });
  await page.locator("#skip").click();
  await expect(page.locator("#watch")).toBeVisible();
  const points = await page.locator(".trial-title").innerText();
  await page.locator("#watch").click();
  await page.locator("#speed").selectOption("0.1");
  await page.locator("#camera").click();
  await page.locator("#seek").fill("0");
  await page.locator("#back").click();
  await expect(page.locator(".trial-title")).toHaveText(
    points.replace(/\n/g, ""),
  );
  await page.locator("#advance").click();
  await expect(page.getByRole("heading", { name: "実験完了" })).toBeVisible();
  await expect(page.locator("#rankList")).toHaveCount(0);
  await page.locator("#share").click();
  await expect(page.locator("dialog a.share")).toHaveAttribute(
    "href",
    /twitter.com\/intent\/tweet/,
  );
  await page.locator("#picture").click();
  await expect(page.locator("dialog img")).toHaveAttribute(
    "src",
    /^data:image\/png/,
  );
  await page.locator("#dismiss").click();
  await page.locator("#again").click();
  await expect(page.locator("#drop")).toBeVisible();
  expect(errors).toEqual([]);
});
test("short portrait and landscape, portrait rotation, manual resume and retirement", async ({
  page,
}) => {
  await home(page);
  await page.locator('[data-mode="hard"]').click();
  await page.locator("#start").click();
  await page.locator("#drop").click();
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
  await page.waitForTimeout(120);
  expect(await page.locator("#floor").innerText()).toBe(floor);
  await page.locator("#resume").click();
  await inside("#floor");
  await inside("#pause");
  await page.locator("#pause").focus();
  await page.keyboard.press("Space");
  await expect(page.locator("#resume")).toBeVisible();
  await page.locator("#retire").click();
  await page.locator("#doRetire").click();
  await expect(page.locator("#home")).toBeVisible();
  await expect(page.locator("#history")).toHaveText("挑戦履歴 (1)");
  await expect(page.locator("#rankPreview")).toContainText("公開準備中");
});
test("manual language, saved settings and empty guest with unavailable ranking", async ({
  page,
}) => {
  await home(page);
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
  await page.locator("#ranking").click();
  await expect(page.locator("#rankList")).toBeVisible();
  await page.locator("#dismiss").click();
  await page.locator("#start").click();
  await page.locator("#retire").click();
  await page.locator("#doRetire").click();
  await expect(page.locator("#again")).toBeVisible();
  await expect(page.locator("#history")).toContainText("(0)");
});
test("storage denied, visibility pause and result without jump", async ({
  page,
}) => {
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
  await page.locator("#resume").click();
  // This short no-input fall can settle before a skip tap. Watch it to completion.
  await expect(page.locator("#watch")).toBeVisible();
  await expect(page.locator("#ui")).toContainText("有効なジャンプなし");
  await page.locator("#advance").click();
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
  await expect(page.locator("#start")).toHaveText("再読み込み");
  await page.locator("#start").click();
  await expect(page.locator("#start")).toHaveText("ゲームを開始");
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
    "every control is reachable without scrolling at " + width + "x" + height,
    async ({ page }) => {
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
            (d && d.scrollHeight > d.clientHeight + 1)
          )
            items.push("panel size");
          for (const el of root.querySelectorAll<HTMLElement>(
            "button,select,input,a,textarea,summary",
          )) {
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
      for (const id of ["language", "guide", "settings", "share", "ranking"]) {
        await page.locator("#" + id).click();
        await fit(id);
        if (id === "share") {
          await page.locator("#picture").click();
          await fit("picture");
        }
        await page.locator("#dismiss").click();
      }
      await page.locator("[data-mode=experiment]").click();
      await page.locator("#editExperiment").click();
      await fit("experiment settings");
      await page.locator("#expFloor").fill("103");
      await page.locator("#expCount").fill("3");
      await page.locator("#expLimit").fill("1");
      await page.locator("#saveExperiment").click();
      await page.locator("#start").click();
      await fit("prepare");
      await page.locator("#drop").click();
      await fit("live");
      await page.locator("#jump").dispatchEvent("click", { detail: 0 });
      await page.locator("#skip").click();
      await page.locator("#watch").waitFor();
      await fit("attempt");
      await page.locator("#watch").click();
      await fit("replay");
      await page.locator("#back").click();
      await page.locator("#advance").click();
      await fit("summary");
      await page.locator("#history").click();
      await fit("history");
    },
  );
}

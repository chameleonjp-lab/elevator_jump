import japaneseLines from "../../src/i18n/dialogue/ja.json" with { type: "json" };
import { openPost } from "./share";
import { test, expect, type Page } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      if (!localStorage.getItem("elevator-jump:1:settings"))
        localStorage.setItem(
          "elevator-jump:1:settings",
          JSON.stringify({ tutorial: false }),
        );
    } catch {
      /* storage-denied scenario */
    }
  });
});

async function resultFits(page: Page) {
  for (const [width, height] of [
    [402, 700],
    [320, 568],
    [700, 402],
    [852, 320],
  ]) {
    await page.setViewportSize({ width, height });
    await page.clock.runFor(48);
    const clipped = async () => {
      await page.clock.runFor(32);
      return page.evaluate(() => {
        const bad: string[] = [];
        for (const cell of document.querySelectorAll<HTMLElement>(
          ".stats .fact",
        )) {
          const value = cell.querySelector("strong")!,
            range = document.createRange();
          range.selectNodeContents(value);
          const bounds = cell.getBoundingClientRect(),
            r = range.getBoundingClientRect();
          if (
            r.left < bounds.left - 1 ||
            r.right > bounds.right + 1 ||
            range.getClientRects().length > 1
          )
            bad.push(value.textContent!);
        }
        const bubble = document.querySelector<HTMLElement>(
          "#resultSpeech:not([hidden])",
        );
        if (bubble) {
          const line = bubble.getBoundingClientRect();
          const stage = document
            .querySelector("#stage")!
            .getBoundingClientRect();
          if (
            line.top < stage.top ||
            line.bottom > stage.bottom ||
            line.left < stage.left ||
            line.right > stage.right
          )
            bad.push(
              "resultSpeech " +
                [
                  line.left,
                  line.top,
                  line.right,
                  line.bottom,
                  stage.left,
                  stage.top,
                  stage.right,
                  stage.bottom,
                ]
                  .map(Math.round)
                  .join("/"),
            );
        }
        if (document.documentElement.scrollHeight > innerHeight + 1)
          bad.push("scroll");
        for (const button of document.querySelectorAll<HTMLElement>(
          ".actions > *",
        )) {
          button.scrollIntoView({ block: "center", behavior: "instant" });
          const b = button.getBoundingClientRect();
          if (
            b.bottom > innerHeight + 1 ||
            b.top < 0 ||
            b.right > innerWidth + 1
          )
            bad.push(
              button.id +
                " " +
                [b.x, b.y, b.width, b.height, innerWidth, innerHeight]
                  .map(Math.round)
                  .join("/"),
            );
        }
        return bad;
      });
    };
    await expect.poll(clipped, { message: width + "×" + height }).toEqual([]);
  }
}
test(
  "five-digit kg values fit and three failures end normal play; attempt and summary open prefilled posts",
  { tag: "@repeated-play" },
  async ({ page }, info) => {
    test.setTimeout(80000);
    await page.addInitScript(() => {
      const key = "elevator-jump:1:settings";
      localStorage.setItem(
        key,
        JSON.stringify({
          ...JSON.parse(localStorage.getItem(key) || "{}"),
          quality: "low",
        }),
      );
    });
    const time = new Date("2030-01-01T00:00:00Z");
    await page.clock.install({ time });
    await page.goto("./");
    await expect(page.locator("[data-mode=normal]")).toBeVisible();
    await expect(page.locator("#postToX")).toBeVisible();
    await expect(page.locator("#postToX")).toBeInViewport({ ratio: 1 });
    await page.locator("[data-mode=normal]").click();
    await page.locator("#force").waitFor();
    await page.clock.pauseAt(new Date(+time + 600000));
    const press = (id: string) =>
      page.locator(id).evaluate((el: HTMLButtonElement) => el.click());
    const heard = new Set<string>();
    const bubble = page.locator("#resultSpeech");
    for (let i = 1; i <= 3; i++) {
      await page.locator("#force").fill("20394");
      await press("#drop");
      await page.clock.runFor(32);
      await page.clock.fastForward(1100);
      await expect(page.locator("#jump")).toBeEnabled();
      await page.keyboard.press("Space");
      await expect(page.locator("#skip")).toBeEnabled();
      await press("#skip");
      for (
        let frame = 0;
        frame < 160 && !(await page.locator("#advance").count());
        frame++
      )
        await page.clock.fastForward(32);
      await page.clock.runFor(32);
      await expect(page.locator(".trial-title")).toContainText("失敗");
      await expect(bubble).toBeVisible();
      await expect(bubble).toHaveAttribute("data-shape", "burst");
      await expect(bubble.locator("svg path")).toHaveCount(1);
      const line = (await bubble.textContent())!;
      const returned =
        (await page.locator(".result-notes dd").last().textContent()) ===
          "再落下" &&
        (await page
          .locator(".sheet")
          .getByText("天井突破", { exact: true })
          .count()) > 0;
      expect(
        (returned ? japaneseLines.returnFall : japaneseLines.early).map((s) =>
          s.replaceAll("¦", ""),
        ),
      ).toContain(line);
      expect(heard.has(line)).toBe(false);
      heard.add(line);
      if (i === 1) {
        expect(await openPost(page)).toContain("失敗 · -300 pt");
        await page.locator("#watch").click();
        await expect(bubble).toBeHidden();
        await page.locator("#back").click();
        await expect(bubble).toHaveText(line);
        await resultFits(page);
        await page.setViewportSize({ width: 402, height: 700 });
        await page.screenshot({ path: info.outputPath("attempt.png") });
      }
      if (i === 3) {
        // A player can close the tab on the last attempt, before tapping through.
        const saved = await page.evaluate(() =>
          JSON.parse(localStorage.getItem("elevator-jump:1:last:normal") ?? "null"));
        expect(saved?.endReason).toBe("gameOver");
        expect(saved.history).toHaveLength(3);
        expect(saved.score).toBe(0);
      }
      await page.locator("#advance").click();
    }
    await expect(page.locator("#ui h1")).toHaveText("3回失敗");
    await expect(bubble).toBeHidden();
    await expect(page.locator("#ranking")).toHaveAttribute("href", /ranking\.html\?game=elevator_jump&difficulty=normal$/);
    await expect(page.locator(".stage-grid,.new-best")).toHaveCount(0);
    await resultFits(page);
    await page.setViewportSize({ width: 402, height: 700 });
    await page.screenshot({ path: info.outputPath("result.png") });
    const result = await openPost(page, true);
    expect(result).toContain("#エレベータージャンプ");
    expect(result).toContain("0");
    expect(result).toMatch(/失敗階層 [0-9]+F/);
    expect(result).not.toContain("開始階");
    // The new blocked-popup route keeps the actual result in this tab.
    await expect(page.locator("#ui h1")).toHaveText("3回失敗");
    // Reproduce a checkpoint produced by the previous release with the
    // same actual completed run, without manufacturing score values.
    await page.evaluate(() => {
      const run = JSON.parse(localStorage.getItem("elevator-jump:1:last:normal") ?? "null");
      if (!run?.endReason || !run.history.length) throw Error("Completed run missing");
      history.replaceState({
        ...history.state,
        elevatorShare: {
          version: 1, screen: "summary", run, resultLine: "", resultGroup: "unhurt",
          best: 0, newBest: false, receipt: "",
        },
      }, "");
    });
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === "elevator-jump:1:last:normal")
          document.documentElement.dataset.rewroteResult = "true";
        set.call(this, key, value);
      };
    });
    await page.reload(); // Also cover browsers that evict the old document.
    await expect(page.locator("#history")).toHaveText("挑戦履歴 (1)");
    await expect(page.locator("#ui h1")).toHaveText("3回失敗");
    expect(await page.locator("html").getAttribute("data-rewrote-result")).toBeNull();
  },
);

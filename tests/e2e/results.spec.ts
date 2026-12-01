import japaneseLines from "../../src/i18n/dialogue/ja.json" with { type: "json" };
import { publishedGameUrl } from "./share";
import { jumpAtRelease } from "./jump";
import { test, expect, type Page } from "@playwright/test";

async function resultFits(page: Page) {
  for (const [width, height] of [
    [402, 700],
    [320, 568],
    [700, 402],
    [852, 320],
  ]) {
    await page.setViewportSize({ width, height });
    const clipped = await page.evaluate(() => {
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
        const stage = document.querySelector("#stage")!.getBoundingClientRect();
        if (
          line.top < stage.top ||
          line.bottom > stage.bottom ||
          line.left < stage.left ||
          line.right > stage.right
        )
          bad.push("resultSpeech");
      }
      if (document.documentElement.scrollHeight > innerHeight + 1)
        bad.push("scroll");
      for (const button of document.querySelectorAll<HTMLElement>(
        ".actions > *",
      )) {
        const b = button.getBoundingClientRect();
        if (b.bottom > innerHeight + 1 || b.top < 0 || b.right > innerWidth + 1)
          bad.push(button.id);
      }
      return bad;
    });
    expect(clipped, width + "×" + height).toEqual([]);
  }
}
test(
  "five-digit kg values fit and three failures end normal play; home and result open prefilled posts",
  { tag: "@repeated-play" },
  async ({ page }, info) => {
    test.setTimeout(80000);
    await page.goto("./");
    await expect(page.locator("#start")).toHaveText("ゲームを開始");
    await page
      .context()
      .route("https://x.com/**", (route) =>
        route.fulfill({ body: "Composer test" }),
      );
    const publicUrl = await publishedGameUrl(page);
    async function compose() {
      const next = page.waitForEvent("popup");
      await page.locator("#share").click();
      const x = await next;
      await x.waitForLoadState();
      const url = new URL(x.url());
      await x.close();
      expect(url.origin + url.pathname).toBe("https://x.com/intent/tweet");
      const text = url.searchParams.get("text")!;
      expect(text).toContain("#エレベータージャンプ");
      expect(text.split("\n").at(-1)).toBe(publicUrl);
      return text;
    }
    const home = await compose();
    await page.locator("#start").click();
    const heard = new Set<string>();
    const bubble = page.locator("#resultSpeech");
    for (let i = 1; i <= 3; i++) {
      await page.locator("#force").fill("20394.32");
      await jumpAtRelease(page);
      await page.locator("#skip").click();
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
        await page.locator("#watch").click();
        await expect(bubble).toBeHidden();
        await page.locator("#back").click();
        await expect(bubble).toHaveText(line);
        await resultFits(page);
        await page.setViewportSize({ width: 402, height: 700 });
        await page.screenshot({ path: info.outputPath("attempt.png") });
      }
      await page.locator("#advance").click();
    }
    await expect(page.locator("#ui h1")).toHaveText("3回失敗");
    await expect(bubble).toBeHidden();
    await resultFits(page);
    await page.setViewportSize({ width: 402, height: 700 });
    await page.screenshot({ path: info.outputPath("result.png") });
    const result = await compose();
    expect(result).not.toBe(home);
    expect(result).toContain("0");
  },
);

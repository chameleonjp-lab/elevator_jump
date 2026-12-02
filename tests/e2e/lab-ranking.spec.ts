import { expect, test } from "@playwright/test";
import manifest from "../../ranking-manifest.json" with { type: "json" };

test("published game counts guests and submits a named Hard result to its own board", async ({ page, baseURL }) => {
  // Exercise the release URL guard while serving only this build and local RPC fixtures.
  await page.route(manifest.canonical_url + "**", async route => {
    const path = route.request().url().slice(manifest.canonical_url.length);
    const response = await route.fetch({ url: new URL(path, baseURL).href });
    await route.fulfill({ response });
  });
  const starts: string[] = [];
  const finishes: Array<{p_play_id: string; p_game_slug: string; p_display_name: string; p_score: number}> = [];
  await page.route("https://*.supabase.co/**", async route => {
    const data = route.request().postDataJSON();
    const method = new URL(route.request().url()).pathname.split("/").pop();
    if (method === manifest.play_count.rpc) {
      starts.push(data.p_game_slug);
      await route.fulfill({ json: true });
    } else if (method === manifest.submission.rpc) {
      finishes.push(data);
      await route.fulfill({ json: { accepted: true, play_id: data.p_play_id } });
    } else if (method === "lab_ranking_page_v1") {
      const rows = finishes.filter(row => row.p_game_slug === data.p_game_slug);
      await route.fulfill({ json: rows.map(row => ({rank_no: 1, display_name: row.p_display_name, best_score: row.p_score})) });
    } else throw Error("Unexpected Lab request");
  });
  await page.goto(manifest.canonical_url);
  await page.locator("[data-mode=normal]").click();
  await expect(page.locator("#gameBar")).toContainText("練習");
  expect(starts).toEqual([]);
  await page.locator("#lessonSkip").click();
  await page.locator("#pause").click();
  await page.locator("#menuRetire").click();
  await page.locator("#doRetire").click();
  await expect(page.locator("#homeName")).toBeVisible();
  expect(starts).toEqual([]);
  await page.locator("#settings").click();
  await page.locator("#tutorial").uncheck();
  await page.locator("#dismiss").click();

  for (const row of manifest.ranking_entries) {
    if (row.mode_id === "hard") await page.locator("#homeName").fill("テスト参加者");
    await page.locator(`[data-mode=${row.mode_id}]`).click();
    if (row.mode_id === "hard") await page.locator("#startHard").click();
    await expect.poll(() => starts.at(-1)).toBe(row.game_slug);
    await page.locator("#pause").click();
    await page.locator("#menuRetire").click();
    await page.locator("#doRetire").click();
    await expect(page.locator("#ranking")).toHaveAttribute("href", new RegExp("difficulty=" + row.mode_id + "$"));
    if (row.mode_id === "hard") {
      await expect(page.locator("#rankPreview")).toContainText("テスト参加者");
      expect(finishes).toMatchObject([{ p_game_slug: row.game_slug, p_score: 0, p_display_name: "テスト参加者" }]);
    } else {
      await expect(page.locator("#rankPreview")).toContainText("記録");
      expect(finishes).toEqual([]);
    }
    await page.locator("#home").click();
  }
  expect(starts).toEqual(manifest.ranking_entries.map(row => row.game_slug));
});

import { describe, expect, it } from "vitest";
import {
  createFallPicker,
  fallMoods,
  loadFallCatalog,
} from "../../src/game/fall-dialogue";
import { locales } from "../../src/i18n";
import {
  fallShapes,
  spokenText,
  speechPhrases,
} from "../../src/ui/speech-balloon";
import type japanese from "../../src/i18n/dialogue/ja.json";

const results = import.meta.glob<typeof japanese>(
  "../../src/i18n/dialogue/*.json",
  { eager: true, import: "default" },
);

describe("fall dialogue", () => {
  it.each(locales)(
    "has 200 distinct remarks, all four moods and intact spoken phrases in $code",
    async ({ code }) => {
      const catalog = await loadFallCatalog(code);
      expect(Object.keys(catalog)).toEqual([...fallMoods]);
      const lines = Object.values(catalog).flat();
      expect(new Set(lines.map(spokenText)).size).toBe(200);
      for (const mood of fallMoods) {
        expect(catalog[mood]).toHaveLength(50);
        expect(fallShapes[mood]).toBeTruthy();
      }
      const resultLines = Object.values(
        results[`../../src/i18n/dialogue/${code}.json`],
      ).flat();
      for (const line of [...lines, ...resultLines]) {
        expect(spokenText(line).trim()).not.toBe("");
        expect(speechPhrases(line).join("")).toBe(spokenText(line));
        expect(line).not.toMatch(/^¦|¦$|¦¦/u);
      }
    },
  );

  it("draws all 200 before repeating and avoids an immediate repeat at the boundary", () => {
    const pick = createFallPicker();
    let previous = "";
    for (let round = 0; round < 3; round++) {
      const seen = new Set<string>();
      for (let i = 0; i < 200; i++) {
        const { mood, index } = pick();
        const key = mood + "-" + index;
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(50);
        expect(key).not.toBe(previous);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
        previous = key;
      }
    }
  });

  it("keeps Japanese phrases, French punctuation and Thai words together", () => {
    expect(speechPhrases("「平気です」って¦声が裏返った。")).toEqual([
      "「平気です」って",
      "声が裏返った。",
    ]);
    expect(speechPhrases("Un mot…¦ vraiment ?!")).toEqual([
      "Un mot…",
      " vraiment ?!",
    ]);
    expect(speechPhrases("กลับมาแล้ว¦ ไม่นึกว่า")).toEqual([
      "กลับมาแล้ว",
      " ไม่นึกว่า",
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { HZ } from "../../src/physics/clock";
import { Recording } from "../../src/replay/record";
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
    "has 40 openings and 240 distinct falling remarks with intact spoken phrases in $code",
    async ({ code }) => {
      const catalog = await loadFallCatalog(code);
      expect(Object.keys(catalog).sort()).toEqual([...fallMoods, "opening"].sort());
      expect(catalog.opening).toHaveLength(40);
      const lines = Object.values(catalog).flat();
      expect(new Set(lines.map(spokenText)).size).toBe(280);
      for (const mood of fallMoods) {
        expect(catalog[mood]).toHaveLength(60);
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

  it("rotates the opening and the falling decks independently without repeats at a refill", () => {
    const pick = createFallPicker();
    let lastOpening = -1, lastRemark = "";
    for (let round = 0; round < 2; round++) {
      const remarks = new Set<string>();
      for (let cycle = 0; cycle < 6; cycle++) {
        const openings = new Set<number>();
        for (let attempt = 0; attempt < 40; attempt++) {
          const [opening, remark] = pick(4 * HZ);
          expect(opening.mood).toBe("opening");
          expect(opening.index).not.toBe(lastOpening);
          openings.add(opening.index);
          lastOpening = opening.index;
          const key = remark.mood + "-" + remark.index;
          expect(key).not.toBe(lastRemark);
          remarks.add(key);
          lastRemark = key;
        }
        expect(openings.size).toBe(40);
      }
      expect(remarks.size).toBe(240);
    }
  });

  it("uses simulation time, including on replay seeks, and never schedules a line at impact", () => {
    const pick = createFallPicker();
    expect(pick(3 * HZ)).toHaveLength(1);
    const cues = pick(9 * HZ + 1);
    expect(cues.map(cue => cue.tick)).toEqual([0, 3 * HZ, 6 * HZ, 9 * HZ]);
    const recording = new Recording(undefined, cues);
    for (const second of [9, 3, 0, 6]) {
      expect(recording.fallCueAt(second * HZ)).toBe(cues[second / 3]);
      if (second > 0) expect(recording.fallCueAt(second * HZ - 1)).toBe(cues[second / 3 - 1]);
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

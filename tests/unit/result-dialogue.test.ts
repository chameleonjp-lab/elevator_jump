import { describe, expect, it } from "vitest";
import {
  createDialoguePicker,
  dialogueGroup,
} from "../../src/game/result-dialogue";
import type { DialogueGroup } from "../../src/game/result-dialogue";
import type { RecordRow } from "../../src/game/types";
import { locales } from "../../src/i18n";
import japanese from "../../src/i18n/dialogue/ja.json";

const catalogs = import.meta.glob<typeof japanese>(
  "../../src/i18n/dialogue/*.json",
  {
    eager: true,
    import: "default",
  },
);

describe("result lines", () => {
  it.each(locales)(
    "has 180 distinct lines covering successful and failed results in $code",
    ({ code }) => {
      const catalog = catalogs[`../../src/i18n/dialogue/${code}.json`];
      expect(Object.keys(catalog).sort()).toEqual(Object.keys(japanese).sort());
      for (const group of Object.keys(japanese) as DialogueGroup[]) {
        expect(catalog[group]).toHaveLength(japanese[group].length);
      }
      const lines = Object.values(catalog)
        .flat()
        .map((line) => line.trim());
      expect(["unhurt", "mild", "moderate", "severe", "critical", "roof", "allClear"]
        .flatMap(group => catalog[group as DialogueGroup])).toHaveLength(98);
      expect(lines).toHaveLength(180);
      expect(new Set(lines).size).toBe(180);
      expect(lines).not.toContain("");
    },
  );

  it("exhausts each group before repeating and changes line across cycle boundaries", () => {
    const pick = createDialoguePicker();
    for (const group of Object.keys(japanese) as DialogueGroup[]) {
      let last = "";
      for (let cycle = 0; cycle < 3; cycle++) {
        const draw = japanese[group].map(() => pick(group, "ja"));
        expect(new Set(draw)).toEqual(new Set(japanese[group]));
        expect(draw[0]).not.toBe(last);
        last = draw.at(-1)!;
      }
    }
  });

  function row(alive: boolean, injury: number, escapedRoof = false) {
    return {
      outcome: {
        alive,
        injuryAfter: [injury],
        newDamage: 0,
        escapedRoof,
        jumpTick: 42,
      },
      timingHint: "near",
      forceHint: "holdForce",
    } as RecordRow;
  }

  it("matches the player's final condition, including damage carried in", () => {
    for (const [injury, group] of [
      [0, "unhurt"],
      [1, "mild"],
      [15, "moderate"],
      [45, "severe"],
      [95, "critical"],
    ] as const) {
      expect(dialogueGroup(row(true, injury), false)).toBe(group);
    }
    expect(dialogueGroup(row(true, 95, true), true)).toBe("critical");
    expect(dialogueGroup(row(true, 45, true), true)).toBe("severe");
    expect(dialogueGroup(row(true, 0, true), true)).toBe("allClear");
    expect(dialogueGroup(row(true, 15, true), false)).toBe("roof");
  });

  it("uses the accepted input and recorded guidance for failed attempts", () => {
    const failed = row(false, 120, true);
    expect(dialogueGroup(failed, false)).toBe("impact");
    for (const [timingHint, group] of [
      ["early", "early"],
      ["slightlyEarly", "early"],
    ] as const) {
      expect(
        dialogueGroup({ ...failed, timingHint, forceHint: "increase" }, false),
      ).toBe(group);
    }
    for (const forceHint of [
      "increaseLittle",
      "increase",
      "increaseLarge",
      "decreaseLittle",
      "decrease",
      "decreaseLarge",
    ]) {
      expect(dialogueGroup({ ...failed, forceHint }, false)).toBe(
        forceHint.startsWith("increase") ? "weak" : "strong",
      );
    }
    failed.outcome.cause = "return";
    expect(dialogueGroup(failed, false)).toBe("returnFall");
    failed.outcome.jumpTick = null;
    expect(dialogueGroup(failed, false)).toBe("noJump");
  });
});

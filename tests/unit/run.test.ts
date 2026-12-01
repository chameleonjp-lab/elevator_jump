import { describe, it, expect } from "vitest";
import {
  createRun,
  beginAttempt,
  applyOutcome,
  makeStages,
  forceGuidance,
  validExperiment,
  DEFAULT_EXPERIMENT,
  pointsForTiming,
  totalScore,
  scoreTitle,
  retire,
} from "../../src/game/run";
import type { PhysicalOutcome } from "../../src/game/types";
const empty = () => Array(18).fill(0) as number[];
function finish(
  run: ReturnType<typeof createRun>,
  alive: boolean,
  injury = empty(),
) {
  const trial = beginAttempt(run, 1000);
  const out: PhysicalOutcome = {
    kind: "settled",
    alive,
    injuryAfter: injury,
    newDamage: 0,
    timingErrorTicks: 0,
    cause: "floor",
    endTick: 200,
    jumpTick: 100,
  };
  applyOutcome(run, trial.key, out);
  return { trial, out };
}
describe("progression", () => {
  it.each(["normal", "hard"] as const)(
    "counts three failures across stages in %s, once per attempt",
    (mode) => {
      const r = createRun(mode, "", 1);
      finish(r, false);
      finish(r, false);
      const { trial, out } = finish(r, true);
      applyOutcome(r, trial.key, out);
      finish(r, false);
      expect([
        r.endReason,
        r.failures,
        r.clears,
        r.history.length,
        r.score,
      ]).toEqual(["gameOver", 3, 1, 4, 0]);
    },
  );
  it("can clear nine after two failures", () => {
    const r = createRun("normal", " Amy ", 2);
    finish(r, false);
    finish(r, false);
    for (let i = 0; i < 9; i++) finish(r, true);
    expect([r.endReason, r.history.length, r.score, r.name]).toEqual([
      "allClear",
      11,
      3500,
      "Amy",
    ]);
  });
  it("awards 800 per hard stage, including consecutive clears, and deducts 500 per failure", () => {
    for (const failures of [0, 1, 2]) {
      const r = createRun("hard", "", 1);
      for (let i = 0; i < failures; i++) finish(r, false);
      for (let i = 1; i <= 9; i++) {
        finish(r, true);
        expect(r.history.at(-1)?.score).toBe(800);
        expect(r.score).toBe(Math.max(0, i * 800 - failures * 500));
      }
      expect(r.endReason).toBe("allClear");
    }
    expect(scoreTitle(7200, "hard")).toBe("title5");
  });
  it("restores carryover and ignores stale end events", () => {
    const r = createRun("hard", "", 1);
    const injury = empty();
    injury[5] = 15;
    finish(r, true, injury);
    const a = beginAttempt(r, 100);
    applyOutcome(r, a.key, { kind: "technical_abort" });
    const b = beginAttempt(r, 100);
    expect(applyOutcome(r, a.key, { kind: "technical_abort" })).toBe(false);
    applyOutcome(r, b.key, {
      kind: "settled",
      alive: false,
      injuryAfter: empty(),
      newDamage: 75,
      timingErrorTicks: null,
      cause: "floor",
      endTick: 99,
      jumpTick: null,
    });
    expect(r.entry).toEqual(injury);
    expect(r.history.length).toBe(2);
  });
  it("preserves seed stages and retries; uniformly draws from valid low floor candidates", () => {
    expect(makeStages("hard", 123)).toEqual(makeStages("hard", 123));
    const buckets = [0, 0, 0, 0];
    for (let i = 0; i < 1200; i++) {
      const s = makeStages("normal", i);
      buckets[s[0].floor - 6]++;
      expect(s[8].floor).toBeGreaterThanOrEqual(97);
      expect(s[8].floor).toBeLessThanOrEqual(103);
    }
    for (const n of buckets) expect(n).toBeGreaterThan(225);
  });
  it("keeps experiment independent of ranked rules", () => {
    const r = createRun("experiment", "whatever", 4, {
      floor: 15,
      count: 3,
      initial: 1,
      carry: true,
    });
    for (let i = 0; i < 10; i++) finish(r, false);
    expect([
      r.endReason,
      r.history.length,
      r.stages.length,
      r.score,
      r.name,
    ]).toEqual([null, 10, 1, 0, ""]);
  });
  it("rejects retirement during live physics, prioritizes terminal results", () => {
    const r = createRun("normal", "", 4);
    finish(r, false);
    finish(r, false);
    const a = beginAttempt(r, 200);
    retire(r);
    expect(r.endReason).toBeNull();
    applyOutcome(r, a.key, {
      kind: "settled",
      alive: false,
      newDamage: 200,
      injuryAfter: empty(),
      endTick: 50,
      cause: "floor",
      timingErrorTicks: null,
      jumpTick: null,
    });
    expect(r.endReason).toBe("gameOver");
  });
});
describe("scoring", () => {
  it("keeps timing boundaries, deduction, zero and titles", () => {
    expect(
      [null, 0, -3, 4, 9, 10, 18, 19, 36, 37].map(pointsForTiming),
    ).toEqual([0, 400, 400, 300, 300, 200, 200, 100, 100, 0]);
    expect(totalScore(1500, 1)).toBe(1000);
    expect(totalScore(0, 3)).toBe(0);
    expect([0, 999, 1000, 2000, 3000, 4000, 4500].map((n) => scoreTitle(n, "normal"))).toEqual([
      "title0",
      "title0",
      "title1",
      "title2",
      "title3",
      "title4",
      "title5",
    ]);
  });
});

it("accepts 6–300 floors and gives seven directional strength hints", () => {
  expect(
    [5, 6, 300, 301].map((floor) =>
      validExperiment({ ...DEFAULT_EXPERIMENT, floor }),
    ),
  ).toEqual([false, true, true, false]);
  expect(
    [0, 0.6, 0.85, 0.98, 1.02, 1.03, 1.19, 1.61].map(forceGuidance),
  ).toEqual([
    "increaseLarge",
    "increase",
    "increaseLittle",
    "holdForce",
    "holdForce",
    "decreaseLittle",
    "decrease",
    "decreaseLarge",
  ]);
});

it("awards exactly 500 once per cleared stage regardless of timing or injury", () => {
  const r = createRun("normal", "", 4);
  const { trial, out } = finish(r, true);
  expect([r.history[0].score, r.score]).toEqual([500, 500]);
  expect(applyOutcome(r, trial.key, out)).toBe(false);
  const second = beginAttempt(r, 200);
  applyOutcome(r, second.key, { ...out, newDamage: 39, timingErrorTicks: -40 });
  expect([r.history[1].score, r.score]).toEqual([500, 1000]);
  finish(r, false);
  expect([r.history[2].score, r.score]).toEqual([0, 500]);
});

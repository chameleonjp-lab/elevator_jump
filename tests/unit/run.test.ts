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
  maxScore,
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
    newDamage: injury.reduce((sum, value) => sum + value, 0),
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
      5700,
      "Amy",
    ]);
  });
  it("awards 700 per hard stage, including consecutive clears, and deducts 300 per failure", () => {
    for (const failures of [0, 1, 2]) {
      const r = createRun("hard", "", 1);
      for (let i = 0; i < failures; i++) finish(r, false);
      for (let i = 1; i <= 9; i++) {
        finish(r, true);
        expect(r.history.at(-1)?.score).toBe(700);
        expect(r.score).toBe(Math.max(0, i * 700 - failures * 300));
      }
      expect(r.endReason).toBe("allClear");
    }
    expect(scoreTitle(6300, "hard")).toBe("title5");
  });
  it("heals hard injuries before the next stage and retry, preserving the recorded injury", () => {
    const r = createRun("hard", "", 1);
    const injury = empty();
    injury[5] = 70;
    finish(r, true, injury);
    expect(r.history[0].outcome.injuryAfter).toEqual(injury);
    expect(r.history[0].score).toBe(490);
    const a = beginAttempt(r, 100);
    expect(a.effectiveForceN).toBe(100);
    expect(a.entry).toEqual(empty());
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
    expect(r.entry).toEqual(empty());
    expect(beginAttempt(r, 100).effectiveForceN).toBe(100);
    expect(r.history.length).toBe(2);
  });
  it("preserves seed stages and retries; uniformly draws from valid low floor candidates", () => {
    expect(makeStages("hard", 123)).toEqual(makeStages("hard", 123));
    const ranges = [[7,12],[9,15],[18,28],[34,42],[48,56],[63,72],[75,91],[95,103],[110,125]];
    const counts = ranges.map(([lo,hi]) => Array<number>(hi-lo+1).fill(0));
    for (let seed = 0; seed < 1200; seed++) {
      const stages = makeStages("normal", seed);
      stages.forEach(({floor}, i) => {
        const [lo,hi] = ranges[i];
        expect(floor).toBeGreaterThanOrEqual(lo);
        expect(floor).toBeLessThanOrEqual(hi);
        counts[i][floor-lo]++;
      });
    }
    for (const range of counts) expect(Math.min(...range)).toBeGreaterThan(0);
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
    for (const mode of ["normal", "hard"] as const) {
      for (const [i, percent] of [20, 40, 60, 80, 95].entries()) {
        const boundary = maxScore(mode) * percent / 100;
        expect(scoreTitle(boundary - 1, mode)).toBe("title" + i);
        expect(scoreTitle(boundary, mode)).toBe("title" + (i + 1));
      }
    }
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

it("deducts the injury once and keeps the timing assessment separate", () => {
  const r = createRun("normal", "", 4);
  const { trial, out } = finish(r, true);
  expect([r.history[0].score, r.score]).toEqual([700, 700]);
  expect(applyOutcome(r, trial.key, out)).toBe(false);
  const second = beginAttempt(r, 200);
  applyOutcome(r, second.key, { ...out, newDamage: 39, timingErrorTicks: -40 });
  expect([r.history[1].score, r.score]).toEqual([595, 1295]);
  finish(r, false);
  expect([r.history[2].score, r.score]).toEqual([-300, 995]);
});

it.each([
  [0, 700, 700], [0.001, 665, 665], [14.999, 665, 665], [15, 595, 595],
  [44.999, 595, 595], [45, 490, 490], [94.999, 490, 490], [95, 350, 350],
])("scores new damage %s in each ranked mode", (damage, normal, hard) => {
  for (const mode of ["normal", "hard"] as const) {
    const run = createRun(mode, "", 3), injury = empty();
    injury[13] = damage;
    finish(run, true, injury);
    expect(run.score).toBe(mode === "normal" ? normal : hard);
    finish(run, false, injury);
    expect(run.history[1].score).toBe(-300);
    expect(run.entry).toEqual(empty());
  }
});

it("carries an experimental injury only when selected and scores only the new damage", () => {
  for (const carry of [false, true]) {
    const run = createRun("experiment", "", 0, { ...DEFAULT_EXPERIMENT, carry });
    const injury = empty();
    injury[13] = 45;
    finish(run, true, injury);
    expect(run.entry).toEqual(carry ? injury : empty());
    const trial = beginAttempt(run, 1000);
    applyOutcome(run, trial.key, { ...run.history[0].outcome, newDamage: 0 });
    expect(run.history.map(row => row.score)).toEqual([490, 700]);
    expect(run.score).toBe(0);
  }
});

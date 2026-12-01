import { expect, it } from "vitest";
import { createRun, beginAttempt, applyOutcome } from "../../src/game/run";
import { practiceRun } from "../../src/game/practice";

it.each([false, true])(
  "preserves score, failures, stages and history after practice (survived=%s)",
  (alive) => {
    const real = createRun("normal", "", 12);
    const initial = structuredClone(real);
    const practice = practiceRun(real, true, true)!;
    const trial = beginAttempt(practice, 4500);
    applyOutcome(practice, trial.key, {
      kind: "settled",
      alive,
      injuryAfter: [...trial.entry],
      newDamage: 0,
      timingErrorTicks: null,
      cause: "floor",
      endTick: 800,
      jumpTick: null,
    });
    expect(practice.history).toHaveLength(1);
    expect(real).toEqual(initial);
    const official = beginAttempt(real, 4500);
    expect(official.stage).toEqual(trial.stage);
    expect(real.history).toHaveLength(0);
  },
);
it("allows guidance again without awarding another practice", () => {
  const run = createRun("normal", "", 7);
  expect(practiceRun(run, true, false)).toBeUndefined();
  expect(practiceRun(run, false, true)).toBeUndefined();
  expect(practiceRun(createRun("hard", "", 7), true, true)).toBeUndefined();
});

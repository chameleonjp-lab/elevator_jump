import { afterEach, expect, it, vi } from "vitest";
import { createRun, beginAttempt, applyOutcome } from "../../src/game/run";
import { firstPracticeStatus, loadSettings } from "../../src/storage/settings";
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

afterEach(() => vi.unstubAllGlobals());

it("recognizes a normal run saved before the tutorial without changing its stored format", () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {getItem: (key: string) => store.get(key) ?? null});
  vi.stubGlobal("navigator", {languages: ["ja"]});
  expect(loadSettings().tutorial).toBe(true);
  store.set("elevator-jump:1:last:normal", JSON.stringify(createRun("normal", "", 7)));
  expect(firstPracticeStatus()).toBe("used");
  expect(loadSettings().tutorial).toBe(false);
  store.set("elevator-jump:1:settings", JSON.stringify({tutorial: true}));
  expect(loadSettings().tutorial).toBe(true);
  expect(firstPracticeStatus()).toBe("used");
});

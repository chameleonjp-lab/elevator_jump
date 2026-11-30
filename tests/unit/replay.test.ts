import { it, expect } from "vitest";
import { Recording } from "../../src/replay/record";
import {
  createSimulation,
  getReference,
  healthyInjury,
  totalSeverity,
} from "../../src/physics/session";
import {
  beginAttempt,
  createRun,
  applyOutcome,
  changeExperiment,
  DEFAULT_EXPERIMENT,
} from "../../src/game/run";
it("retains events between regular samples for playback without advancing simulation", () => {
  const injury = healthyInjury(),
    ref = getReference(2, injury),
    sim = createSimulation({
      floor: 2,
      injury,
      forceN: ref.forceN,
      passengers: [],
    }),
    record = new Recording();
  record.sample(sim);
  const events: string[] = [];
  while (!sim.closed) {
    if (sim.tick === ref.tick) sim.jump();
    const done = sim.step();
    events.push(...sim.stepEvents);
    record.sample(sim, Boolean(done));
  }
  expect(events).toContain("jump");
  expect(record.eventsBetween(0, sim.tick)).toEqual(events);
  const end = sim.tick;
  record.at(0);
  record.at(end / 2);
  expect(sim.tick).toBe(end);
});
it("uses selected severity for entry and retains changed experimental settings per trial", () => {
  for (let i = 0; i < 3; i++) {
    const r = createRun("experiment", "", 3, {
      ...DEFAULT_EXPERIMENT,
      initial: i,
    });
    expect(totalSeverity(r.entry)).toBe(i);
  }
  const r = createRun("experiment", "", 3, { ...DEFAULT_EXPERIMENT, seed: 3 });
  const a = beginAttempt(r, 4500);
  applyOutcome(r, a.key, {
    kind: "settled",
    alive: true,
    newDamage: 0,
    injuryAfter: healthyInjury(),
    timingErrorTicks: null,
    cause: "none",
    endTick: 200,
    jumpTick: null,
  });
  changeExperiment(r, { ...DEFAULT_EXPERIMENT, seed: 4, floor: 100 });
  const b = beginAttempt(r, 8000);
  expect([
    a.experiment?.seed,
    a.stage.floor,
    b.experiment?.seed,
    b.stage.floor,
  ]).toEqual([3, 30, 4, 100]);
});

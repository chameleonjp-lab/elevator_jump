import { expect, it } from "vitest";
import {
  createSimulation,
  generatePassengers,
  getReference,
  healthyInjury,
} from "../../src/physics/session";
import { trajectory } from "./trajectory";
it("uses stable non-overlapping slots and generates only additional passengers", () => {
  const extra = generatePassengers(2, 1, 3, 103);
  expect(extra).toHaveLength(2);
  expect(extra).toEqual(generatePassengers(2, 1, 3, 103));
  const s = createSimulation({
    floor: 103,
    forceN: 1000,
    injury: healthyInjury(),
    passengers: extra,
  });
  expect(new Set(s.frame().people.map((h) => h.x)).size).toBe(3);
});
it("closes three simultaneous jumps with detached panels and scores the player only", () => {
  const ref = getReference(103, healthyInjury(), 3);
  const extra = generatePassengers(2, 1, 3, 103).map((p) => ({
    ...p,
    jumpTick: ref.tick,
    forceN: 140000,
  }));
  const a = trajectory(103, ref.forceN, ref.tick, healthyInjury(), extra);
  expect(a.result.kind).toBe("settled");
  expect(a.result.alive).toBe(true);
  expect(a.result.ceilingBroken).toBe(true);
});
it("detects an actual passenger contact on a reproducible three-body trajectory", () => {
  const ref = getReference(103, healthyInjury(), 3);
  const a = trajectory(
    103,
    ref.forceN,
    ref.tick,
    healthyInjury(),
    generatePassengers(11, 1, 3, 103),
  );
  expect(a.events.has("passenger")).toBe(true);
});

it("settles the 300-floor pileup when a fallen carrier's head leaves the rider's feet", () => {
  const sim = createSimulation({
    floor: 300,
    forceN: 0,
    injury: healthyInjury(),
    passengers: generatePassengers(4, 1, 3, 300),
  });
  while (!sim.closed) sim.step();
  expect(sim.outcome?.kind).toBe("settled");
});

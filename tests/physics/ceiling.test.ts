import { expect, it } from "vitest";
import { trajectory } from "./trajectory";
it("breaks a moving panel before arresting the head and follows the fatal return", () => {
  const a = trajectory(103, 200000, 840);
  expect(a.breakTick).not.toBeNull();
  expect(a.upAfterBreak).toBe(true);
  expect(a.result.kind).toBe("settled");
  expect(a.result.alive).toBe(false);
  expect(a.result.cause).toBe("return");
  expect(a.result.endTick - a.breakTick!).toBeGreaterThan(90);
});
import {
  createSimulation,
  generatePassengers,
  getReference,
  healthyInjury,
} from "../../src/physics/session";
it("supports a returning passenger on the solid lip beside a broken panel", () => {
  const floor = 5,
    ref = getReference(floor, healthyInjury());
  const s = createSimulation({
    floor,
    forceN: ref.forceN,
    injury: healthyInjury(),
    passengers: generatePassengers(7, 1, 3, floor),
  });
  while (!s.closed) {
    if (s.tick === ref.tick) s.jump();
    s.step();
  }
  const frame = s.frame(),
    npc = frame.people[1];
  expect(s.outcome?.kind).toBe("settled");
  expect(npc.y).toBeCloseTo(2.49);
  const panel = frame.panels[Math.floor((npc.x + 1.2) / 0.8)];
  expect(panel.broken).toBe(false);
  expect(frame.panels.some((p) => p.broken)).toBe(true);
});
import { roofRelativeSpeed } from "../../src/physics/ceiling";
it("catches a head during the last moving fraction of a tick before the cabin stops", () => {
  expect(roofRelativeSpeed(0.15, -5, -5.08, -80, 0.004, false)).toBe(75);
  expect(roofRelativeSpeed(0.35, -5, -5.08, -80, 0.004, false)).toBeNull();
});

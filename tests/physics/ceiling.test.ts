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
it("does not snap a passenger back onto an intact panel after entering the cabin", () => {
  const floor = 5,
    ref = getReference(floor, healthyInjury(), 3);
  const s = createSimulation({
    floor,
    forceN: ref.forceN,
    injury: healthyInjury(),
    passengers: generatePassengers(3, 1, 3, floor),
  });
  while (!s.closed) {
    if (s.tick === ref.tick) s.jump();
    s.step();
  }
  const frame = s.frame(),
    npc = frame.people[1];
  expect(s.outcome?.kind).toBe("settled");
  expect(npc.y).toBeCloseTo(0);
  const panel = frame.panels[Math.floor((npc.x + 1.2) / 0.8)];
  expect(panel.broken).toBe(false);
  expect(frame.panels.some((p) => p.broken)).toBe(true);
});
import { roofRelativeSpeed } from "../../src/physics/ceiling";
it("catches a head during the last moving fraction of a tick before the cabin stops", () => {
  expect(roofRelativeSpeed(0.15, -5, -5.08, -80, 0.004, false)).toBe(75);
  expect(roofRelativeSpeed(0.35, -5, -5.08, -80, 0.004, false)).toBeNull();
});

it("breaks the next sheet under a descending passenger and records contact with the floor", () => {
  const s = createSimulation({
    floor: 30,
    injury: healthyInjury(),
    forceN: 28000,
    passengers: generatePassengers(13, 0, 3, 30),
  });
  // Keep the player in flight while the passenger re-enters the cabin.
  s.jump();
  let dislodged = false;
  while (!s.closed) {
    const previous = s.frame();
    s.step();
    const f = s.frame(),
      rider = f.people[1];
    if (!previous.panels[2].broken && f.panels[2].broken) {
      expect(rider.verticalSpeed).toBeLessThan(0);
      // A fast rider can cross the sheet within one step. Compare the swept
      // feet with the roof, allowing the contact tolerance in the solver.
      expect(previous.people[1].y - previous.cabinY).toBeGreaterThan(2.45 - .04);
      expect(rider.y - f.cabinY).toBeLessThanOrEqual(2.45 + .04);
      expect(rider.trackingFlight).toBe(true);
      dislodged = true;
    }
  }
  expect(dislodged).toBe(true);
  expect(s.frame().people[1].y).toBe(0);
  expect(s.outcome?.kind).toBe("settled");
});

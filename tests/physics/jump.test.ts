import { expect, it } from "vitest";
import { impulse, distributeImpulse } from "../../src/physics/jump";
import { createSimulation, healthyInjury } from "../../src/physics/session";
import { stopTick } from "../../src/physics/clock";
const create = (forceN: number) =>
  createSimulation(
    { floor: 5, forceN, injury: healthyInjury(), passengers: [] },
    { tick: 0 },
  );
it("distributes 120 N·s once across a 70 kg body", () => {
  const j = impulse(1000, 1);
  expect(j).toBe(120);
  expect(j / 70).toBeCloseTo(1.714285714);
  expect(
    distributeImpulse(j, [5, 30, 20, 15]).reduce((a, b) => a + b),
  ).toBeCloseTo(j);
  expect(impulse(NaN, 1)).toBe(0);
});
it("accepts a single supported push, including the last open tick", () => {
  const s = create(1000);
  while (s.tick < stopTick(5) - 1) s.step();
  expect(s.jump()).toBe("accepted");
  expect(s.jump()).toBe("closed");
  s.step();
  expect(s.jump()).toBe("closed");
  s.step();
  expect(s.jump()).toBe("closed");
  const idle = create(0);
  expect(idle.jump()).toBe("no_contact");
  expect(idle.jump()).toBe("closed");
});
it("releases the unassisted body at impact and only reports terminal once", () => {
  const s = create(0);
  while (!s.closed) s.step();
  expect(s.outcome?.newDamage).toBeGreaterThan(0);
  expect(s.outcome?.jumpTick).toBeNull();
  expect(s.step()).toBeNull();
  const invalid = create(NaN);
  invalid.step();
  expect(invalid.outcome?.alive).toBeNull();
});
it("applies no impulse and awards no timing credit for a 0 N press", () => {
  const a = create(0),
    b = create(0);
  while (!a.closed) {
    if (a.tick === 60) expect(a.jump()).toBe("no_contact");
    a.step();
    b.step();
  }
  expect(a.outcome?.jumpTick).toBeNull();
  expect(b.outcome?.jumpTick).toBeNull();
  expect(a.outcome?.alive).toBe(b.outcome?.alive);
  expect(a.outcome?.newDamage).toBeCloseTo(b.outcome!.newDamage);
});

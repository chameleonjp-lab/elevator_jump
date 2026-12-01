import { expect, it } from "vitest";
import {
  startLanding,
  advanceLanding,
  landingGeometry,
} from "../../src/physics/landing";
import { createSimulation, healthyInjury } from "../../src/physics/session";

function land(speed: number, height: number) {
  const state = startLanding(speed, height);
  const ticks = [0, -1, -1, -1];
  let tick = 0;
  while (!state.settled && tick < 800) {
    advanceLanding(state);
    tick++;
    const g = landingGeometry(state);
    expect(
      Math.min(g.kneeY - 0.078, g.elbowY - 0.066, g.palmY - 0.04),
    ).toBeGreaterThan(-1e-7);
    for (const [i, down] of [
      state.kneeDown,
      state.elbowDown,
      state.palmDown,
    ].entries())
      if (down && ticks[i + 1] === -1) ticks[i + 1] = tick;
  }
  expect(state.settled).toBe(true);
  expect(ticks[1]).toBeGreaterThan(0);
  expect(ticks[2]).toBeGreaterThan(ticks[1]);
  expect(ticks[3]).toBeGreaterThan(ticks[2]);
  return ticks;
}
it.each([1.57, 1.75, 1.88])(
  "contacts progress in physical order and respond to return speed for %i m",
  (h) => {
    const soft = land(9, h),
      hard = land(75, h),
      extreme = land(340, h);
    expect(hard[1]).toBeLessThan(soft[1]);
    expect(extreme[1]).toBeLessThan(hard[1]);
  },
);
it("latches the long-flight state at 20 m from the exterior of the roof", () => {
  for (const forceN of [4000, 42000]) {
    const s = createSimulation({
      floor: 6,
      passengers: [],
      forceN,
      injury: healthyInjury(),
    });
    s.jump();
    let far = false,
      returned = false;
    while (!s.closed) {
      s.step();
      const f = s.frame(),
        p = f.people[0];
      if (!far && p.longFlight)
        expect(p.y - f.cabinY - 2.45).toBeGreaterThanOrEqual(20);
      far = far || p.longFlight;
      returned = returned || !!p.landingMotion;
    }
    expect(far).toBe(forceN === 42000);
    if (far) expect(returned).toBe(true);
  }
});

it("absorbs a two-metre roof overshoot on the feet and stands after a moderate injury", () => {
  const s = createSimulation({
    floor: 6,
    forceN: 14800,
    injury: healthyInjury(),
    passengers: [],
  });
  let peak = -Infinity,
    deepest = 0;
  const events = new Set<string>();
  while (!s.closed) {
    if (s.tick === 203) s.jump();
    s.step();
    const f = s.frame(),
      rider = f.people[0];
    peak = Math.max(peak, rider.y - f.cabinY - 2.45);
    if (rider.returnAge < 120 && rider.y === 0)
      deepest = Math.max(deepest, rider.knee);
    f.events.forEach((e) => events.add(e));
  }
  const end = s.frame().people[0];
  expect(peak).toBeCloseTo(2, 1);
  expect(s.outcome?.alive).toBe(true);
  expect(s.outcome!.newDamage).toBeGreaterThanOrEqual(15);
  expect(s.outcome!.newDamage).toBeLessThan(45);
  expect(
    [...events].filter((e) =>
      ["kneeContact", "elbowContact", "palmContact"].includes(e),
    ),
  ).toEqual([]);
  expect(deepest).toBeGreaterThan(0.85);
  expect(end.knee).toBeLessThan(0.2);
  expect(Math.abs(end.tilt)).toBeLessThan(0.06);
  expect(end.pose).toBe("aching");
});

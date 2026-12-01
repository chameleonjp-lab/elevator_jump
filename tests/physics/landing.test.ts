import { expect, it } from "vitest";
import { startLanding, advanceLanding, landingPose, type Joint } from "../../src/physics/landing";
import { createSimulation, generatePassengers, healthyInjury } from "../../src/physics/session";
import { GEOMETRY } from "../../src/physics/elevator";
import { HZ, stopTick } from "../../src/physics/clock";

function impact(tilt: number, spin: number, vx: number) {
  const state = startLanding({x:0, y:0, z:-.42, height:1.75, knee:.35, speed:50, gripping:false, tilt, spin, vx});
  const first = new Map<Joint, number>();
  for (let t = 0; t < 3 * HZ; t++) {
    advanceLanding(state);
    for (const [k, p] of Object.entries(state.points)) {
      if (p.y < p.r-1e-8 || Math.abs(p.x)+p.r > GEOMETRY.width/2+1e-8 ||
          Math.abs(p.z)+p.r > GEOMETRY.depth/2+1e-8) throw Error(k+" outside cabin");
      if (!first.has(k as Joint) && p.y <= p.r+.0001) first.set(k as Joint,t);
    }
  }
  return {first, pose:landingPose(state)};
}
it("lets momentum change the side of the fall and which joints hit first", () => {
  const left = impact(.75,4,1.2), right = impact(-.6,-6,-1), upright = impact(0,2,0);
  expect(left.pose.head.x).toBeLessThan(-.5);
  expect(right.pose.head.x).toBeGreaterThan(.5);
  expect(left.first.get("kneeR")!).toBeLessThan(left.first.get("kneeL")!);
  expect(right.first.get("kneeL")!).toBeLessThan(right.first.get("kneeR")!);
  expect(upright.first.get("handR")!).toBeLessThan(upright.first.get("elbowR")!);
  expect(impact(-.6,-6,-1)).toEqual(right);
});

it.each([false,true])("starts the three-second limit at the actual landing (roof flight: %s)", (jump) => {
  const sim = createSimulation({floor:30, forceN:200000, injury:healthyInjury(), passengers:[]});
  if (jump) sim.jump();
  let contact: number | undefined;
  while (!sim.closed) {
    sim.step();
    if (sim.frame().people[0].landingMotion) contact ??= sim.tick;
  }
  expect(sim.outcome).toMatchObject({kind:"settled",alive:false});
  if (jump) expect(contact!).toBeGreaterThan(stopTick(30)+3*HZ);
  else expect(contact).toBe(stopTick(30));
  expect(sim.tick-contact!).toBeLessThanOrEqual(3*HZ);
  expect(sim.tick-contact!).toBeGreaterThan(0);
  expect(sim.frame().people[0].landingMotion).toBeTruthy();
});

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
  let passive = false;
  while (!s.closed) {
    if (s.tick === 203) s.jump();
    s.step();
    const f = s.frame(),
      rider = f.people[0];
    peak = Math.max(peak, rider.y - f.cabinY - 2.45);
    if (rider.returnAge < 120 && rider.y === 0)
      deepest = Math.max(deepest, rider.knee);
    passive ||= !!rider.landingMotion;
  }
  const end = s.frame().people[0];
  expect(peak).toBeCloseTo(2, 1);
  expect(s.outcome?.alive).toBe(true);
  expect(s.outcome!.newDamage).toBeGreaterThanOrEqual(15);
  expect(s.outcome!.newDamage).toBeLessThan(45);
  expect(passive).toBe(false);
  expect(deepest).toBeGreaterThan(0.85);
  expect(end.knee).toBeLessThan(0.2);
  expect(Math.abs(end.tilt)).toBeLessThan(0.06);
  expect(end.pose).toBe("aching");
});

it("freezes the last recorded pose at three seconds in a moving three-person pile", () => {
  const sim = createSimulation({floor:15, forceN:0, injury:healthyInjury(),
    passengers:generatePassengers(3,0,3,15)});
  while (!sim.closed) sim.step();
  expect(sim.tick).toBe(stopTick(15,3) + 3 * HZ);
  const last = sim.frame();
  expect(last.people[0].landingMotion).toBeTruthy();
  expect(sim.outcome).toMatchObject({kind:"settled",alive:false});
  sim.step();
  expect(sim.frame()).toEqual(last);
});

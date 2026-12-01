import { expect, it } from "vitest";
import {
  createSimulation,
  getReference,
  healthyInjury,
  generatePassengers,
} from "../../src/physics/session";
function carried(value: number) {
  const injury = healthyInjury();
  injury[14] = value;
  return injury;
}
it("uses the same individual holding pose for the preview and first physics step", () => {
  for (const floor of [5, 103]) {
    const extra = generatePassengers(11, 1, 3, floor);
    extra[1].injury = carried(40);
    const s = createSimulation({
      floor,
      forceN: 1000,
      injury: carried(20),
      passengers: extra,
    });
    const entry = s.frame().people;
    expect(entry.map((p) => p.pose)).toEqual([
      "crouch",
      floor === 5 ? "stand" : "brace",
      "crouch",
    ]);
    s.step();
    expect(s.frame().people.map((p) => [p.pose, p.knee, p.arm])).toEqual(
      entry.map((p) => [p.pose, p.knee, p.arm]),
    );
  }
});
it.each([
  [0, "relief"],
  [8, "aching"],
  [44.99, "aching"],
  [45, "down"],
] as const)(
  "settles damage %i in pose %s without shifting its support",
  (value, pose) => {
    const injury = carried(value),
      floor = 5,
      ref = getReference(floor, injury);
    const s = createSimulation({
      floor,
      forceN: ref.forceN,
      injury,
      passengers: [],
    });
    let prior = s.frame(),
      sawJump = false;
    while (!s.closed) {
      prior = s.frame();
      if (s.tick === ref.tick) s.jump();
      s.step();
      expect(s.stepEvents).toEqual(s.frame().events);
      if (s.stepEvents.includes("jump")) sawJump = true;
    }
    expect(sawJump).toBe(true);
    expect(s.outcome?.newDamage).toBe(0);
    const end = s.frame().people[0];
    expect(end.pose).toBe(pose);
    expect(end.y).toBe(prior.people[0].y);
    expect(end.tilt).toBeCloseTo(prior.people[0].tilt, 3);
    expect(s.outcome?.alive).toBe(true);
  },
);

it("keeps each rider's side-specific injuries on the frame that recorded them", () => {
  const injury = healthyInjury(),
    passengerInjury = healthyInjury();
  injury[13] = 55;
  passengerInjury[10] = 72;
  const npc = generatePassengers(7, 1, 2, 30);
  npc[0].injury = passengerInjury;
  const sim = createSimulation({
    floor: 30,
    forceN: 0,
    passengers: npc,
    injury,
  });
  const start = sim.frame();
  while (!sim.closed) sim.step();
  expect(start.people.map((p) => p.injury)).toEqual([injury, passengerInjury]);
  expect(sim.frame().people[0].injury).not.toEqual(start.people[0].injury);
});

it.each([6, 15, 30, 103])(
  "keeps every rider on the rear rail until their own takeoff or impact at %iF",
  (floor) => {
    const passengers = generatePassengers(1, 0, 3, floor);
    passengers[0].jumpTick = 12;
    passengers[0].forceN = 10000;
    passengers[1].jumpTick = null;
    passengers[1].injury = carried(40);
    const sim = createSimulation({
      floor,
      passengers,
      injury: carried(15),
      forceN: 15000,
    });
    const hands = () => sim.frame().people.map((person) => person.grippingRail);
    expect(hands()).toEqual([true, true, true]);
    sim.advanceAttached(12);
    sim.step();
    expect(hands()).toEqual([true, false, true]);
    expect(sim.jump()).toBe("accepted");
    expect(hands()).toEqual([false, false, true]);
    const end = sim.frame().stopTick;
    while (sim.tick < end - 1) sim.step();
    expect(hands()[2]).toBe(true);
    sim.step();
    expect(hands()).toEqual([false, false, false]);
  },
);

it("holds on after a zero-strength attempt until the cabin hits", () => {
  const sim = createSimulation({
    floor: 15,
    forceN: 0,
    injury: healthyInjury(),
    passengers: [],
  });
  expect(sim.jump()).toBe("no_contact");
  expect(sim.frame().people[0].grippingRail).toBe(true);
  while (sim.tick < sim.frame().stopTick) sim.step();
  expect(sim.frame().people[0].grippingRail).toBe(false);
  expect(sim.frame().people[0].railReleaseAge).toBe(0);
});

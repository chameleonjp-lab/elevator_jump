import { expect, it } from "vitest";
import { trajectory } from "./trajectory";
import { LIMIT, stopTick } from "../../src/physics/clock";
it("tracks the maximum-force experiment beyond the old 60 second cutoff", () => {
  const a = trajectory(300, 200000, 0);
  expect(a.result.endTick).toBeGreaterThan(60 * 120);
  expect(a.result.endTick).toBeLessThan(LIMIT);
  expect(a.result.kind).toBe("settled");
});
it("keeps tracking the player beyond bottom contact", () => {
  const a = trajectory(5, 8500, stopTick(5) - 1);
  expect(a.result.endTick).toBeGreaterThan(stopTick(5) + 89);
  expect(a.result.alive).toBe(true);
});
import {
  createSimulation,
  healthyInjury,
  generatePassengers,
  getReference,
} from "../../src/physics/session";
import { compressionDamage } from "../../src/physics/contacts";
it("keeps results identical for batched steps, a rendered run, and a skipped run", () => {
  function replay(batch: number, render: boolean) {
    const s = createSimulation({
      floor: 103,
      forceN: 45000,
      injury: healthyInjury(),
      passengers: generatePassengers(2, 1, 3, 103),
    });
    while (!s.closed) {
      for (let i = 0; i < batch && !s.closed; i++) {
        if (s.tick === 945) s.jump();
        s.step();
      }
      if (render) s.frame();
    }
    return s.outcome;
  }
  expect(replay(1, true)).toEqual(replay(2, true));
  expect(replay(1, true)).toEqual(replay(240, false));
});
it("subtracts quiet preload and accrues excess supported weight even without motion", () => {
  const a = healthyInjury();
  expect(compressionDamage(a, 0, 70, 1 / 120)).toBe(0);
  for (let i = 0; i < 120; i++) compressionDamage(a, 70, 70, 1 / 120);
  expect(a.reduce((x, y) => x + y, 0)).toBeCloseTo(5.85);
});
it("closing the player input allows scheduled passengers to continue", () => {
  const extra = generatePassengers(2, 1, 2, 30).map((p) => ({
    ...p,
    jumpTick: 10,
    forceN: 50000,
  }));
  const s = createSimulation({
    floor: 30,
    forceN: 1000,
    injury: healthyInjury(),
    passengers: extra,
  });
  s.closeInput();
  expect(s.inputClosed).toBe(true);
  expect(s.closed).toBe(false);
  for (let i = 0; i < 11; i++) s.step();
  expect(s.frame().people[1].y).toBeGreaterThan(s.frame().cabinY);
});

it.each([
  [30, 13],
  [15, 16],
  [6, 23],
])(
  "finishes the player’s landing without restarting contact on a pile at floor %i, seed %i",
  (floor, seed) => {
    const injury = healthyInjury();
    const ref = getReference(floor, injury, 3);
    const run = (batch: number) => {
      const sim = createSimulation({
        floor,
        injury,
        forceN: Math.round(ref.forceN * 1.25),
        passengers: generatePassengers(seed, 0, 3, floor),
      });
      while (!sim.closed) {
        for (let i = 0; i < batch && !sim.closed; i++) {
          if (sim.tick === ref.tick - 15) sim.jump();
          sim.step();
        }
        sim.frame();
      }
      expect(sim.outcome?.kind).toBe("settled");
      const player = sim.frame().people[0];
      expect(player.trackingFlight).toBe(false);
      expect(player.y).toBeCloseTo(0);
      expect(sim.tick).toBeLessThan(stopTick(floor) + 12 * 120);
      return sim.outcome;
    };
    expect(run(1)).toEqual(run(480));
  },
);

it.each([true, false])(
  "finishes on the player's landing with another rider still airborne (player jumps: %s)",
  (jump) => {
    const floor = 30,
      injury = healthyInjury(),
      ref = getReference(floor, injury, 2);
    const npc = generatePassengers(13, 0, 2, floor)[0];
    function play(passengers: (typeof npc)[]) {
      const sim = createSimulation({
        floor,
        injury,
        forceN: ref.forceN,
        passengers,
        hardOccupants: 2,
      });
      while (!sim.closed) {
        if (jump && sim.tick === ref.tick) sim.jump();
        sim.step();
      }
      return { outcome: sim.outcome!, frame: sim.frame() };
    }
    const solo = play([]);
    const shared = play([{ ...npc, jumpTick: 0, forceN: 135000 }]);
    expect(shared.outcome.kind).toBe("settled");
    expect(shared.outcome.alive).toBe(jump);
    expect(shared.outcome.injuryAfter).toEqual(solo.outcome.injuryAfter);
    expect(shared.outcome.endTick).toBe(solo.outcome.endTick);
    expect(shared.frame.people[1].outside).toBe(true);
    expect(["jump", "fall"]).toContain(shared.frame.people[1].pose);
    expect(shared.frame.panels.some((p) => p.broken && p.y > 10)).toBe(true);
  },
);

it("includes an actual hit to the player while ending with another rider in flight", () => {
  const floor = 30,
    injury = healthyInjury(),
    ref = getReference(floor, injury, 3);
  const sim = createSimulation({
    floor,
    injury,
    forceN: ref.forceN,
    passengers: generatePassengers(13, 0, 3, floor),
  });
  while (!sim.closed) {
    if (sim.tick === ref.tick) sim.jump();
    sim.step();
  }
  expect(sim.outcome).toMatchObject({
    kind: "settled",
    alive: true,
    cause: "passenger",
  });
  expect(sim.outcome!.newDamage).toBeGreaterThan(15);
  expect(sim.frame().people[1].outside).toBe(true);
});

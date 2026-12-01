import { expect, it } from "vitest";
import { createRun, beginAttempt, makeStages } from "../../src/game/run";
import { stopTick } from "../../src/physics/clock";
import {
  createSimulation,
  generatePassengers,
  getReference,
  healthyInjury,
} from "../../src/physics/session";
import { effectiveRatio } from "../../src/physics/session";
import { survivesAt } from "../../src/physics/timing";

it("draws eight cumulative increments of 20–25 floors after a fixed 15F start", () => {
  const increments = new Set<number>();
  for (let seed = 0; seed < 50; seed++) {
    const stages = makeStages("hard", seed);
    expect(stages).toHaveLength(9);
    expect(stages[0].floor).toBe(15);
    stages.forEach((stage, i) => {
      if (i) increments.add(stage.floor - stages[i - 1].floor);
      expect(stage.hardOccupants).toBe(stage.passengers.length + 1);
    });
  }
  expect([...increments].sort()).toEqual([20, 21, 22, 23, 24, 25]);
});

it("actually reaches the ground sooner at the same floor with three aboard", () => {
  const injury = healthyInjury();
  const arrival = ([2, 3] as const).map((hardOccupants) => {
    const sim = createSimulation({
      floor: 15,
      hardOccupants,
      passengers: generatePassengers(42, 0, hardOccupants, 15, hardOccupants),
      forceN: 0,
      injury,
    });
    while (!sim.stepEvents.includes("brake") && !sim.closed) sim.step();
    expect(sim.frame().floor).toBe(1);
    expect(sim.jump()).toBe("closed");
    return sim.tick;
  });
  expect(arrival).toEqual([293, 251]);
});

it("uses the selected experiment headcount for the simulation and jump reference", () => {
  for (const [count, arrival] of [[1, 352], [2, 293], [3, 251]]) {
    const run = createRun("experiment", "", 42, {floor:15, count, initial:0, carry:false});
    const trial = beginAttempt(run, 0);
    expect(trial.reference).toEqual(getReference(15, run.entry, count));
    const sim = createSimulation({floor:15, passengers:trial.stage.passengers, injury:run.entry, forceN:0});
    while (!sim.stepEvents.includes("brake")) sim.step();
    expect(sim.tick).toBe(arrival);
  }
});

it("uses the actual load for the timing cue, trial grade and strength", () => {
  const r = createRun("hard", "", 1);
  const stage = r.stages[0];
  expect(stage.hardOccupants).toBe(3);
  const ref = getReference(stage.floor, r.entry, 3);
  expect(ref.tick).toBeLessThan(stopTick(stage.floor, 3));
  expect(ref.forceN).toBeGreaterThan(getReference(stage.floor, r.entry).forceN);
  const trial = beginAttempt(r, ref.forceN);
  expect(trial.reference).toEqual(ref);
  expect(survivesAt({ ...stage, effectiveForceN: ref.forceN * effectiveRatio(r.entry), injury: r.entry }, ref.tick)).toBe(true);
});

it("sometimes gives a passenger the measured jump time and strength adjusted to their own mass", () => {
  const floor = 95,
    healthy = healthyInjury();
  for (const load of [2, 3] as const) {
    const ref = getReference(floor, healthy, load);
    const choices = new Set<string>();
    for (let seed = 0; seed < 32; seed++) {
      const passengers = generatePassengers(seed, 1, load, floor, load);
      for (const p of passengers) {
        const matched =
          p.jumpTick === ref.tick &&
          p.forceN === Math.round((ref.forceN * p.massKg) / 70);
        choices.add(
          matched ? "accurate" : p.jumpTick === null ? "hold" : "mistimed",
        );
        if (!matched) continue;
        const sim = createSimulation({
          floor,
          hardOccupants: load,
          passengers,
          injury: healthy,
          forceN: ref.forceN,
        });
        sim.advanceAttached(ref.tick);
        while (!sim.closed) {
          if (sim.tick === ref.tick) sim.jump();
          sim.step();
        }
        const rider = sim.frame().people.find((h) => h.id === p.id)!;
        expect(rider.launchAge).toBe(sim.tick - ref.tick);
        expect(rider.alive).toBe(true);
        expect(rider.y).toBeCloseTo(0);
        expect(["relief", "aching"]).toContain(rider.pose);
      }
    }
    expect(choices).toEqual(new Set(["accurate", "hold", "mistimed"]));
  }
});

it("keeps 215F playable at ranked strength and reports when the injured sandbox exceeds its limit", () => {
  for (const hardOccupants of [2, 3] as const) {
    const floor = 215;
    const passengers = generatePassengers(
      42,
      8,
      hardOccupants,
      floor,
      hardOccupants,
    );
    for (const legInjury of [0, 15, 40, 70]) {
      const injury = healthyInjury();
      injury[14] = legInjury;
      const ref = getReference(floor, injury, hardOccupants);
      if (legInjury === 70) {
        expect(ref.survivalReachable).toBe(false);
        expect(ref.forceN).toBe(200000);
        expect(survivesAt({ floor, passengers, hardOccupants, injury, effectiveForceN: ref.forceN * effectiveRatio(injury) }, ref.tick)).toBe(false);
        continue;
      }
      expect(ref.survivalReachable).toBe(true);
      for (const tick of [ref.tick, ref.tick - 1])
        expect(
          survivesAt({ floor, passengers, hardOccupants, injury, effectiveForceN: ref.forceN * effectiveRatio(injury) }, tick),
        ).toBe(true);
    }
  }
});

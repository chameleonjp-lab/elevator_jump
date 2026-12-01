import { describe, expect, it } from "vitest";
import { G, HZ, height, stopTick } from "../../src/physics/clock";
import { cabinAt } from "../../src/physics/elevator";
import {
  createSimulation,
  generatePassengers,
  getReference,
  healthyInjury,
} from "../../src/physics/session";
import { effectiveRatio } from "../../src/physics/session";
import { survivesAt } from "../../src/physics/timing";

describe("the displayed fall and the measured jump use one clock", () => {
  it.each([6, 30, 103, 300])(
    "counts each passed floor and brakes at the measured ground tick from %iF",
    (floor) => {
      const sim = createSimulation({
        floor,
        injury: healthyInjury(),
        passengers: [],
        forceN: 0,
      });
      const end = stopTick(floor);
      const seconds = Math.sqrt((2 * height(floor)) / G);
      expect(end / HZ - seconds).toBeGreaterThanOrEqual(0);
      expect(end / HZ - seconds).toBeLessThan(1 / HZ);
      for (let tick = 1; tick <= end; tick++) {
        const before = sim.frame().floor;
        sim.step();
        const f = sim.frame();
        expect(f.cabinY).toBeCloseTo(
          Math.max(0, height(floor) - (G * (tick / HZ) ** 2) / 2),
          8,
        );
        expect(f.floor).toBe(1 + Math.ceil(f.cabinY / 3));
        expect(
          f.events.some((e) => ["brake", "pass", "approach"].includes(e)),
        ).toBe(f.floor < before);
        expect(f.events.includes("brake")).toBe(tick === end);
      }
      expect(sim.inputClosed).toBe(true);
    },
  );

  it.each([
    [6, 1, 0],
    [30, 3, 35],
    [103, 3, 0],
    [300, 2, 70],
  ])("matches full play at %iF, %i riders, injury %i", (floor, count, hurt) => {
    const injury = healthyInjury();
    injury[13] = hurt;
    const input = {
      floor,
      injury,
      passengers: generatePassengers(15, 0, count, floor),
    };
    const ref = getReference(floor, injury, count);
    for (const tick of new Set([
      0,
      11,
      ref.tick - 9,
      ref.tick,
      stopTick(floor,count) - 1,
    ])) {
      const sim = createSimulation({ ...input, forceN: ref.forceN });
      for (let i = 0; i < tick; i++) sim.step();
      const accepted = sim.jump() === "accepted";
      while (!sim.closed) sim.step();
      expect(survivesAt({ ...input, effectiveForceN: ref.forceN * effectiveRatio(injury) }, tick)).toBe(
        accepted && sim.outcome?.alive === true,
      );
    }
    expect(survivesAt({ ...input, effectiveForceN: ref.forceN * effectiveRatio(injury) }, stopTick(floor,count))).toBe(false);
  });

  it("never advertises the calibrated jump when the chosen strength cannot survive it", () => {
    const injury = healthyInjury();
    const reference = getReference(6, injury, 1);
    const input = { floor:6, injury, passengers:[] };
    expect(survivesAt({...input,effectiveForceN:0},reference.tick)).toBe(false);
    expect(survivesAt({...input,effectiveForceN:reference.forceN},reference.tick)).toBe(true);
  });

  it("tracks the player through the broken roof, apex and reentry until contact", () => {
    const sim = createSimulation({
      floor: 30,
      injury: healthyInjury(),
      passengers: [],
      forceN: 35000,
    });
    sim.jump();
    let outside = 0,
      insideOnReturn = 0,
      top = 0,
      landed = 0,
      apex = false;
    while (!sim.closed) {
      sim.step();
      const f = sim.frame(),
        p = f.people[0];
      if (p.outside) {
        outside++;
        expect(p.trackingFlight).toBe(true);
        expect(p.y).toBeGreaterThan(cabinAt(30, f.tick));
        top = Math.max(top, p.y);
        if (p.verticalSpeed < 0) apex = true;
      } else if (outside && p.trackingFlight) insideOnReturn++;
      else if (outside && !landed) {
        landed = f.tick;
        expect(p.returnAge).toBe(0);
        expect(p.y).toBeCloseTo(f.cabinY, 5);
      }
    }
    expect(top).toBeGreaterThan(height(30) + 30);
    expect(apex).toBe(true);
    expect(insideOnReturn).toBeGreaterThan(0);
    expect(landed).toBeGreaterThan(0);
  });
  it("keeps the view inside when only a passenger breaks through the roof", () => {
    const passengers = generatePassengers(1, 0, 2, 30);
    passengers[0].jumpTick = 0;
    passengers[0].forceN = 35000;
    const sim = createSimulation({
      floor: 30,
      injury: healthyInjury(),
      passengers,
      forceN: 0,
    });
    let left = false;
    while (!sim.closed) {
      sim.step();
      const people = sim.frame().people;
      if (people[1].outside) left = true;
      expect(people[0].trackingFlight).toBe(false);
    }
    expect(left).toBe(true);
  });
});

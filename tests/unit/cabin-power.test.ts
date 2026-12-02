import { expect, it } from "vitest";
import { planCabinPower, readCabinPower } from "../../src/game/cabin-power";
import { stopTick } from "../../src/physics/clock";

it("dims from a starting floor of 20 and restores both ends of the drop", () => {
  for (const start of [19, 20, 24, 25, 103, 215, 300]) {
    const end = stopTick(start),
      plan = planCabinPower(123, { floor: start, index: 0, passengers: [] }, "experiment");
    const levels = Array.from(
      { length: end + 1 },
      (_, t) => readCabinPower(plan, t, 12).brightness,
    );
    expect(levels[0]).toBe(1);
    expect(levels[end]).toBe(1);
    expect(readCabinPower(plan, end + 5, 1).brightness).toBe(1);
    if (start < 20) expect(Math.min(...levels)).toBe(1);
    else {
      expect(Math.min(...levels)).toBeLessThan(0.4);
      expect(Math.min(...levels)).toBeGreaterThan(0.12);
      const maxStep = Math.max(
        ...levels.slice(1).map((n, i) => Math.abs(n - levels[i])),
      );
      expect(maxStep).toBeLessThan(0.04);
      expect(
        levels.every(
          (n, i) => readCabinPower(plan, i, 12, true).brightness >= n,
        ),
      ).toBe(true);
    }
  }
});

it.each([
  [15, 0], [19, 0], [20, 1], [25, 1], [26, 1], [44, 1],
  [45, 1], [48, 1], [49, 2], [70, 2], [71, 2], [79, 2],
  [80, 2], [83, 2], [84, 3], [85, 3], [215, 3],
])("on a hard drop from %iF, blanks one five-floor run in each of %i bands", (floor, count) => {
  const bands = [[16, 25], [45, 70], [80, floor]];
  for (const hardOccupants of [2, 3] as const) {
    const stage = { index: 2, floor, hardOccupants, passengers: [] };
    for (let seed = 0; seed < 12; seed++) {
      const plan = planCabinPower(seed, stage, "hard");
      expect(planCabinPower(seed, stage, "hard")).toEqual(plan);
      const blank = Array.from({ length: floor }, (_, i) => i + 1)
        .filter(f => !readCabinPower(plan, 100, f).floorVisible);
      expect(blank).toHaveLength(count * 5);
      for (const [low, high] of bands.slice(0, count)) {
        const run = blank.filter(f => f >= low && f <= high);
        expect(run).toHaveLength(5);
        expect(run).toEqual(Array.from({ length: 5 }, (_, i) => run[0] + i));
        expect(readCabinPower(plan, 100, run[0], true).floorVisible).toBe(false);
        expect(readCabinPower(plan, 0, run[0]).floorVisible).toBe(true);
        expect(readCabinPower(plan, stopTick(floor, hardOccupants), run[0]).floorVisible).toBe(true);
      }
    }
  }
});

it("varies the five hidden floors within every hard band across games", () => {
  const stage = { index: 5, floor: 120, hardOccupants: 2 as const, passengers: [] };
  for (const [low, high] of [[16, 25], [45, 70], [80, 120]]) {
    const starts = new Set<number | undefined>();
    for (let seed = 0; seed < 24; seed++) {
      const plan = planCabinPower(seed, stage, "hard");
      starts.add(Array.from({ length: high - low + 1 }, (_, i) => low + i)
        .find(f => !readCabinPower(plan, 100, f).floorVisible));
    }
    expect(starts.size).toBeGreaterThan(1);
  }
});

it.each(["normal", "experiment"] as const)("keeps all floors visible in %s", mode => {
  const stage = { index: 5, floor: 120, passengers: [] };
  const plan = planCabinPower(42, stage, mode);
  for (let floor = 1; floor <= stage.floor; floor++)
    expect(readCabinPower(plan, 100, floor).floorVisible).toBe(true);
});

it("starts normal cabin faults at stage three even at 18F, with readable digits throughout", () => {
  for (const [index, floor] of [12,15,18,34,48,63,75,95,125].entries()) {
    const plan = planCabinPower(17, {index,floor,passengers:[]}, "normal");
    expect(!!plan).toBe(index >= 2);
    if (!plan) continue;
    const samples = Array.from({length:plan.end}, (_,t) => readCabinPower(plan,t,floor));
    expect(samples.every(p => p.floorVisible)).toBe(true);
    expect(Math.min(...samples.map(p => p.lamp))).toBeLessThan(.7);
    expect(Math.min(...samples.map(p => p.brightness))).toBeLessThan(.5);
    expect(samples.every((_,t) => readCabinPower(plan,t,floor,true).lamp === 1)).toBe(true);
  }
});

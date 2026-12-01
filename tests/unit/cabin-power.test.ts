import { expect, it } from "vitest";
import { planCabinPower, readCabinPower } from "../../src/game/cabin-power";
import { stopTick } from "../../src/physics/clock";

it("dims from a starting floor of 20 and restores both ends of the drop", () => {
  for (const start of [19, 20, 24, 25, 103, 215, 300]) {
    const end = stopTick(start),
      plan = planCabinPower(123, { floor: start, index: 0 });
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

it("blanks exactly five consecutive floors only on hard drops from 25F or higher", () => {
  const positions = new Set<number>();
  for (const floor of [19, 20, 24, 25, 26, 35, 215])
    for (const hardOccupants of [undefined, 2, 3] as const)
      for (let seed = 0; seed < 24; seed++) {
        const stage = { index: 2, floor, hardOccupants };
        const plan = planCabinPower(seed, stage),
          again = planCabinPower(seed, stage);
        expect(again).toEqual(plan);
        const blank = Array.from({ length: floor }, (_, i) => i + 1).filter(
          (f) => !readCabinPower(plan, 100, f).floorVisible,
        );
        if (!hardOccupants || floor < 25) {
          expect(blank).toEqual([]);
          continue;
        }
        expect(blank).toHaveLength(5);
        expect(blank).toEqual(
          Array.from({ length: 5 }, (_, i) => blank[0] + i),
        );
        expect(blank[0]).toBeGreaterThanOrEqual(11);
        expect(blank.at(-1)!).toBeLessThan(floor);
        if (floor === 25) positions.add(blank[0]);
        expect(readCabinPower(plan, 0, blank[0]).floorVisible).toBe(true);
        expect(
          readCabinPower(plan, stopTick(floor, hardOccupants), blank[0])
            .floorVisible,
        ).toBe(true);
        expect(readCabinPower(plan, 100, blank[0], true).floorVisible).toBe(
          false,
        );
      }
  expect(positions.size).toBeGreaterThan(3);
});

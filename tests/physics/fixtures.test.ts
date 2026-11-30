import { expect, it } from "vitest";
import rows from "./fixtures.json";
import { trajectory } from "./trajectory";
it.each(rows)(
  "replays floor $floor, force $forceN and input tick $tick",
  (row) => {
    const a = trajectory(row.floor, row.forceN, row.tick);
    expect(a.result.alive).toBe(row.alive);
    expect(a.result.endTick).toBe(row.endTick);
    expect(a.result.cause).toBe(row.cause);
    expect(a.breakTick).toBe(row.breakTick);
    expect(a.apex).toBeCloseTo(row.apexM, 2);
  },
);

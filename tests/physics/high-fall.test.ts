import { expect, it } from "vitest";
import { trajectory } from "./trajectory";
import { healthyInjury, getReference } from "../../src/physics/session";
for (const floor of [2, 5, 30, 103])
  it("reproduces survival and failure at floor " + floor, () => {
    const ref = getReference(floor, healthyInjury());
    expect(trajectory(floor, ref.forceN, ref.tick).result.alive).toBe(true);
    expect(trajectory(floor, 200000, 0).result.alive).toBe(false);
  });

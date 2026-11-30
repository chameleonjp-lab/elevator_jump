import { expect, it } from "vitest";
import { trajectory } from "./trajectory";
import {
  effectiveRatio,
  getReference,
  healthyInjury,
} from "../../src/physics/session";
import { damage } from "../../src/physics/contacts";
for (const floor of [30, 103])
  it("allows a near-fatal leg injury to survive floor " + floor, () => {
    const injury = healthyInjury();
    injury[14] = 100;
    injury[5] = 80;
    const ref = getReference(floor, injury);
    expect(effectiveRatio(injury)).toBe(0.35);
    expect(trajectory(floor, ref.forceN, ref.tick, injury).result.alive).toBe(
      true,
    );
    expect(
      trajectory(floor, ref.forceN, ref.tick - 1, injury).result.alive,
    ).toBe(true);
  });
it("retains new damage for a repeated contact with a capped body part", () => {
  const injury = healthyInjury();
  injury[0] = 100;
  const raw = damage(injury, 4, "ceiling");
  expect(raw).toBeGreaterThan(injury.reduce((a, b) => a + b) - 100);
  expect(damage(injury, 0, "floor")).toBe(0);
});

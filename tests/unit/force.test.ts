import { expect, it } from "vitest";
import { forceKg, forceNewtons, maxForceKg } from "../../src/ui/force";

it("retains every previously valid whole-newton input after kg display and re-entry", () => {
  expect(maxForceKg).toBe(20394.32);
  expect(forceKg(4500)).toBe(458.87);
  for (let n = 0; n <= 200000; n++) {
    if (forceNewtons(forceKg(n)) !== n)
      throw Error("Round-trip failed at " + n);
  }
});

it("always suggests the correct direction and a bounded kg adjustment", async () => {
  const { adjustmentKg } = await import("../../src/ui/force");
  for (const reference of [10007, 24100, 77386]) {
    for (const force of [
      0,
      reference - 7,
      reference,
      reference + 7,
      100000,
      200000,
    ]) {
      const change = adjustmentKg(force, reference);
      if (Math.abs(force - reference) <= reference * 0.02)
        expect(change).toBe(0);
      else expect(Math.sign(change)).toBe(Math.sign(reference - force));
      expect(Math.abs(change)).toBeLessThanOrEqual(
        Math.abs(forceKg(reference) - forceKg(force)),
      );
    }
  }
});

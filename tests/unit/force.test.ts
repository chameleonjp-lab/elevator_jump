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

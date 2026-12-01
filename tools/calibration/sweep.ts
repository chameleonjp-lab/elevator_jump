import { readFileSync, writeFileSync } from "node:fs";
import { fallGravity, height, stopTick } from "../../src/physics/clock";
import { ratios, healthyInjury } from "../../src/physics/contacts";
import { physicsVersion } from "../../src/physics/calibration";
import { createSimulation, type Outcome } from "../../src/physics/session";
function option(key: string) {
  return process.argv
    .find((a) => a.startsWith("--" + key + "="))
    ?.split("=")[1];
}
const hardOccupants = process.argv.includes("--hard-three") ? 3
  : process.argv.includes("--two") ? 2 : undefined;
const firstFloor = 2;
const floors = (option("floors") ?? "2-300")
  .split(",")
  .flatMap((range) => {
    const [a, b] = range.split("-").map(Number);
    return Array.from({ length: (b || a) - a + 1 }, (_, i) => a + i);
  });
const tablePath = new URL(
  hardOccupants === 3
    ? "../../src/physics/hard-three-table.json"
    : hardOccupants === 2 ? "../../src/physics/two-table.json"
    : "../../src/physics/table.json",
  import.meta.url,
);
const { rows } = JSON.parse(readFileSync(tablePath, "utf8")) as {
  rows: number[][];
};
function run(floor: number, injury: number[], forceN: number, tick: number) {
  const s = createSimulation(
    { floor, forceN, injury, passengers: [], hardOccupants },
    { tick },
  );
  s.advanceAttached(tick);
  while (!s.closed) {
    if (s.tick === tick) s.jump();
    s.step();
  }
  if (s.outcome?.kind !== "settled")
    throw Error("incomplete trajectory " + [floor, forceN, tick]);
  return s.outcome;
}
interface Candidate {
  tick: number;
  forceN: number;
  o: Outcome;
}
function isBetter(candidate: Candidate, best: Candidate | undefined) {
  if (!best) return true;
  if (candidate.o.alive !== best.o.alive) return candidate.o.alive === true;
  if (candidate.o.newDamage !== best.o.newDamage)
    return candidate.o.newDamage < best.o.newDamage;
  if (candidate.o.landingImpulse !== best.o.landingImpulse)
    return candidate.o.landingImpulse < best.o.landingImpulse;
  if (candidate.tick !== best.tick) return candidate.tick > best.tick;
  return candidate.forceN < best.forceN;
}
let officialWidth = Infinity,
  officialMissing = 0,
  worstWidth = Infinity,
  checked = 0,
  worstEnd = 0,
  missing = 0;
const evidence = [];
for (const floor of floors)
  for (const [profile, q] of ratios.entries()) {
    const injury = healthyInjury();
    injury[14] = [0, 15, 40, 70][profile];
    const end = stopTick(floor, hardOccupants);
    const target =
      (Math.sqrt(2 * fallGravity(hardOccupants) * height(floor)) * 70) /
      (0.12 * q);
    let best: Candidate | undefined;
    const candidates = [0.84, 0.92, 0.97, 1, 1.03, 1.08].map((v) =>
      Math.min(200000, Math.round(v * target)),
    );
    for (const forceN of new Set(candidates))
      for (const lead of [1, 2, 3, 4, 6, 9]) {
        const tick = end - lead,
          o = run(floor, injury, forceN, tick);
        checked++;
        worstEnd = Math.max(worstEnd, o.endTick);
        const candidate = { tick, forceN, o };
        if (isBetter(candidate, best)) best = candidate;
      }
    const { tick, forceN, o } = best!;
    let width = 0;
    for (let t = tick; t < end && run(floor, injury, forceN, t).alive; t++)
      width++;
    for (
      let t = tick - 1;
      t >= 0 && width < 10 && run(floor, injury, forceN, t).alive;
      t--
    )
      width++;
    // Ranked stages always start healthy. The sandbox can carry an injury
    // that puts a high-floor jump beyond the force slider.
    if (floor >= 15 && floor <= 215 && profile === 0) {
      officialWidth = Math.min(width, officialWidth);
      if (!o.alive) officialMissing++;
    }
    worstWidth = Math.min(width, worstWidth);
    if (!o.alive) missing++;
    rows[(floor - firstFloor) * 4 + profile] = [
      floor,
      profile,
      tick,
      forceN,
      Number(o.alive),
      +o.newDamage.toFixed(6),
      +o.landingImpulse.toFixed(6),
    ];
    if ([2, 15, 30, 103, 215, 300].includes(floor))
      evidence.push({
        floor,
        q,
        tick,
        forceN,
        width,
        endTick: o.endTick,
        alive: o.alive,
        damage: o.newDamage,
      });
  }
writeFileSync(
  tablePath,
  JSON.stringify({ version: physicsVersion, rows }) + "\n",
);
console.log(
  JSON.stringify(
    {
      checked,
      officialWidth,
      officialMissing,
      worstWidth,
      worstEnd,
      missing,
      evidence,
    },
    null,
    2,
  ),
);
if (officialWidth < 2 || officialMissing) process.exitCode = 1;

import {
  createSimulation,
  healthyInjury,
  generatePassengers,
  getReference,
} from "../../src/physics/session";
import { stopTick } from "../../src/physics/clock";

// Sample all nine official base heights, both permitted extra counts and the q boundary.
const floors = [2, 3, 5, 10, 15, 20, 30, 50, 75, 80, 100, 103, 300];
let count = 0,
  aborts = 0,
  maxTick = 0,
  maxIdentity = "",
  survivors = 0;
for (const floor of floors)
  for (const total of [2, 3])
    for (let seed = 0; seed < 8; seed++)
      for (const qMin of [false, true]) {
        const entry = healthyInjury();
        if (qMin) entry[14] = 70;
        const ref = getReference(floor, entry,total);
        const npc = generatePassengers(seed, 1, total, floor);
        for (const [at, force] of [
          [ref.tick, ref.forceN],
          [0, 200000],
          [stopTick(floor,total), 0],
        ]) {
          const s = createSimulation({
            floor,
            forceN: force,
            injury: entry,
            passengers: npc,
          });
          while (!s.closed) {
            if (s.tick === at) s.jump();
            s.step();
          }
          count++;
          if (s.outcome?.kind !== "settled") aborts++;
          if (s.outcome?.alive) survivors++;
          if (s.tick > maxTick) {
            maxTick = s.tick;
            maxIdentity = [floor, total, seed, qMin, at, force].join(",");
          }
        }
      }
console.log(JSON.stringify({ count, aborts, survivors, maxTick, maxIdentity }));
if (aborts) process.exitCode = 1;

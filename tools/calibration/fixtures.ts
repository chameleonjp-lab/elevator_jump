import { writeFileSync } from "node:fs";
import { trajectory } from "../../tests/physics/trajectory";
import {
  getReference,
  healthyInjury,
  generatePassengers,
} from "../../src/physics/session";
const rows = [];
for (const floor of [2, 5, 30, 103, 300]) {
  const r = getReference(floor, healthyInjury());
  for (const [tick, forceN] of [
    [r.tick, r.forceN],
    [0, 200000],
  ]) {
    const a = trajectory(floor, forceN, tick);
    rows.push({
      floor,
      forceN,
      tick,
      alive: a.result.alive,
      endTick: a.result.endTick,
      cause: a.result.cause,
      breakTick: a.breakTick,
      apexM: Number(a.apex.toFixed(3)),
    });
  }
}
writeFileSync(
  new URL("../../tests/physics/fixtures.json", import.meta.url),
  JSON.stringify(rows, null, 2) + "\n",
);
const npc = generatePassengers(11, 1, 3, 103),
  ref = getReference(103, healthyInjury(), 3);
const a = trajectory(103, ref.forceN, ref.tick, healthyInjury(), npc);
console.log(
  "NPC sample",
  JSON.stringify({
    end: a.result.endTick,
    alive: a.result.alive,
    events: [...a.events],
  }),
);

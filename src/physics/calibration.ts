import type { HardOccupants } from "../game/types";
import threeAboard from "./hard-three-table.json";
import data from "./table.json";
import { effectiveRatio, ratios } from "./contacts";
export const physicsVersion = "lift-3";
export function getReference(
  floor: number,
  injury: number[],
  occupants?: HardOccupants,
) {
  const idx = ratios.indexOf(effectiveRatio(injury));
  const table = occupants === 3 ? threeAboard : data;
  const firstFloor = occupants === 3 ? 15 : 2;
  const row = (table.rows as number[][])[
    (floor - firstFloor) * ratios.length + idx
  ];
  if (
    table.version !== physicsVersion ||
    !row ||
    row[0] !== floor ||
    row[1] !== idx
  )
    throw Error("calibration_missing");
  return { tick: row[2], forceN: row[3], survivalReachable: Boolean(row[4]) };
}

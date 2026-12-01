import twoAboard from "./two-table.json";
import threeAboard from "./hard-three-table.json";
import data from "./table.json";
import { effectiveRatio, ratios } from "./contacts";
export const physicsVersion = "lift-5";
export function getReference(
  floor: number,
  injury: number[],
  occupants = 1,
) {
  const idx = ratios.indexOf(effectiveRatio(injury));
  const table = occupants === 3 ? threeAboard : occupants === 2 ? twoAboard : data;
  const firstFloor = 2;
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

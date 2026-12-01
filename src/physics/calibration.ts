import data from "./table.json";
import { effectiveRatio, ratios } from "./contacts";
export const physicsVersion = "lift-3";
export function getReference(floor: number, injury: number[]) {
  const idx = ratios.indexOf(effectiveRatio(injury));
  const row = (data.rows as number[][])[(floor - 2) * ratios.length + idx];
  if (
    data.version !== physicsVersion ||
    !row ||
    row[0] !== floor ||
    row[1] !== idx
  )
    throw Error("calibration_missing");
  return { tick: row[2], forceN: row[3], survivalReachable: Boolean(row[4]) };
}

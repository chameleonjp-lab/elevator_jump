import type { Stage } from "./types";
import { seededRandom } from "./random";
import { HZ, stopTick } from "../physics/clock";

interface LightDip {
  start: number;
  duration: number;
  depth: number;
}
export interface CabinPowerPlan {
  end: number;
  dips: LightDip[];
  lowestBlankFloor: number | null;
}
export const normalPower = { brightness: 1, floorVisible: true } as const;

export function planCabinPower(
  seed: number,
  stage: Pick<Stage, "index" | "floor" | "hardOccupants">,
): CabinPowerPlan | undefined {
  if (stage.floor < 20) return;
  const next = seededRandom(
    seed ^ Math.imul(stage.index + 1, 0x85ebca6b) ^ stage.floor,
  );
  const end = stopTick(stage.floor, stage.hardOccupants);
  // Both the departure floor and the final ten floors stay readable.
  const lowestBlankFloor =
    stage.hardOccupants && stage.floor >= 25
      ? 11 + Math.floor(next() * (stage.floor - 15))
      : null;
  const dips: LightDip[] = [];
  let start = HZ * (0.3 + next() * 0.6);
  while (start < end) {
    const duration = HZ * (0.85 + next() * 0.55);
    if (start + duration >= end) break;
    dips.push({ start, duration, depth: 0.68 + next() * 0.16 });
    start += duration + HZ * (0.32 + next() * 1.0);
  }
  return { end, dips, lowestBlankFloor };
}

export function readCabinPower(
  plan: CabinPowerPlan | undefined,
  tick: number,
  floor: number,
  reducedMotion = false,
) {
  if (!plan || tick <= 0 || tick >= plan.end) return normalPower;
  const low = plan.lowestBlankFloor;
  let brightness = 1;
  for (const dip of plan.dips) {
    if (tick < dip.start) break;
    const progress = (tick - dip.start) / dip.duration;
    if (progress >= 1) continue;
    brightness -=
      dip.depth *
      Math.sin(Math.PI * progress) ** 2 *
      (reducedMotion ? 0.35 : 1);
    break;
  }
  return {
    brightness,
    floorVisible: low === null || floor < low || floor >= low + 5,
  };
}

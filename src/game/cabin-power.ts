import type { Mode, Stage } from "./types";
import { seededRandom } from "./random";
import { HZ, stopTick, occupantCount } from "../physics/clock";

interface LightDip {
  start: number;
  duration: number;
  depth: number;
}
export interface CabinPowerPlan {
  end: number;
  dips: LightDip[];
  flicker: boolean;
  blankStarts: number[];
}
export const normalPower = { brightness: 1, lamp: 1, floorVisible: true } as const;
const blankLength = 5;
const hardFloorBands = [[16, 25], [45, 70], [80, Infinity]] as const;

export function planCabinPower(
  seed: number,
  stage: Pick<Stage, "index" | "floor" | "hardOccupants" | "passengers">,
  mode: Mode,
): CabinPowerPlan | undefined {
  if (mode === "normal" ? stage.index < 2 : stage.floor < 20) return;
  const next = seededRandom(
    seed ^ Math.imul(stage.index + 1, 0x85ebca6b) ^ stage.floor,
  );
  const end = stopTick(stage.floor, occupantCount(stage));
  const blankStarts: number[] = [];
  if (mode === "hard") {
    for (const [low, high] of hardFloorBands) {
      const lastStart = Math.min(stage.floor, high) - blankLength + 1;
      if (lastStart >= low)
        blankStarts.push(low + Math.floor(next() * (lastStart - low + 1)));
    }
  }
  const dips: LightDip[] = [];
  let start = HZ * (0.3 + next() * 0.6);
  while (start < end) {
    const duration = HZ * (0.85 + next() * 0.55);
    if (start + duration >= end) break;
    dips.push({ start, duration, depth: 0.68 + next() * 0.16 });
    start += duration + HZ * (0.32 + next() * 1.0);
  }
  return { end, dips, flicker: mode === "normal", blankStarts };
}

export function readCabinPower(
  plan: CabinPowerPlan | undefined,
  tick: number,
  floor: number,
  reducedMotion = false,
) {
  if (!plan || tick <= 0 || tick >= plan.end) return normalPower;
  let brightness = 1, lamp = 1;
  for (const dip of plan.dips) {
    if (tick < dip.start) break;
    const progress = (tick - dip.start) / dip.duration;
    if (progress >= 1) continue;
    brightness -=
      dip.depth *
      Math.sin(Math.PI * progress) ** 2 *
      (reducedMotion ? 0.35 : 1);
    // The diffuser briefly loses power twice as the cabin lighting dips.
    // Limit the change to the lamp itself; the digits have an independent supply.
    if (plan.flicker && !reducedMotion)
      lamp -= .95 * Math.sin(Math.PI * progress) ** 2 * Math.sin(2 * Math.PI * progress) ** 2;
    break;
  }
  return {
    brightness, lamp,
    floorVisible: !plan.blankStarts.some(low => floor >= low && floor < low + blankLength),
  };
}

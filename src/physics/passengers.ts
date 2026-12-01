import { getReference } from "./calibration";
import { healthyInjury } from "./contacts";
import type { HardOccupants } from "../game/types";
import { stopTick, height, fallGravity } from "./clock";
export interface Passenger {
  id: string;
  massKg: number;
  heightM: number;
  slotId: number;
  jumpTick: number | null;
  forceN: number;
  injury?: number[];
}
export function generatePassengers(
  seed: number,
  stageIndex: number,
  count: number,
  floor: number,
  hardOccupants?: HardOccupants,
): Passenger[] {
  let state = (seed ^ Math.imul(stageIndex + 1, 0x9e3779b1)) >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return Array.from({ length: Math.min(2, Math.max(0, count - 1)) }, (_, i) => {
    const heightM = 1.57 + random() * 0.31;
    const massKg = Math.round(66 * (heightM / 1.7) ** 2 + random() * 10);
    const choice = random();
    const rider = { id: "npc" + (i + 1), massKg, heightM, slotId: i + 1 };
    if (hardOccupants && choice >= 0.3 && choice < 0.55) {
      const reference = getReference(floor, healthyInjury(), hardOccupants);
      return {
        ...rider,
        jumpTick: reference.tick,
        forceN: Math.round((reference.forceN * massKg) / 70),
      };
    }
    const jumpTick =
      choice < 0.3
        ? null
        : Math.max(
            0,
            stopTick(floor, hardOccupants) - 1 - Math.floor(random() * 32),
          );
    const impactSpeed = Math.sqrt(
      2 * fallGravity(hardOccupants) * height(floor),
    );
    return {
      ...rider,
      jumpTick,
      forceN: Math.round(
        ((0.65 + random() * 0.8) * massKg * impactSpeed) / 0.12,
      ),
    };
  });
}

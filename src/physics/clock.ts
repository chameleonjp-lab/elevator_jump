import type { HardOccupants } from "../game/types";

export const HZ = 120;
export const DT = 1 / HZ;
export const G = 9.81;
export const LIMIT = 120 * HZ;
export const height = (floor: number) => (floor - 1) * 3;
export const fallSpeedFactor = (occupants?: HardOccupants) =>
  occupants === 3 ? 1.12 : 1;
export const fallGravity = (occupants?: HardOccupants) =>
  G * fallSpeedFactor(occupants) ** 2;
export const stopTick = (floor: number, occupants?: HardOccupants) =>
  Math.ceil(Math.sqrt((2 * height(floor)) / fallGravity(occupants)) * HZ);

import type { HardOccupants } from "../game/types";

export const HZ = 120;
export const DT = 1 / HZ;
export const G = 9.81;
export const LIMIT = 120 * HZ;
export const height = (floor: number) => (floor - 1) * 3;
export const occupantCount = (input: { hardOccupants?: HardOccupants; passengers: readonly unknown[] }) =>
  input.hardOccupants ?? input.passengers.length + 1;
export const fallSpeedFactor = (occupants = 1) =>
  occupants === 3 ? 1.12 : occupants === 2 ? 1.06 : 1;
export const fallGravity = (occupants = 1) =>
  G * fallSpeedFactor(occupants) ** 2;
export const stopTick = (floor: number, occupants = 1) =>
  Math.ceil(Math.sqrt((2 * height(floor)) / fallGravity(occupants)) * HZ);

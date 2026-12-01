import { G, HZ, height } from "./clock";
export const cabinAt = (floor: number, tick: number, gravity = G) =>
  Math.max(0, height(floor) - (gravity * (tick / HZ) ** 2) / 2);
export const GEOMETRY = {
  width: 2.4,
  depth: 2,
  roof: 2.45,
  floorThickness: 0.12,
  railHeight: 0.98,
  railZ: -0.83,
  panelWidth: 0.8,
} as const;

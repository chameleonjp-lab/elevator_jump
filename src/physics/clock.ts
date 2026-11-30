export const HZ = 120;
export const DT = 1 / HZ;
export const G = 9.81;
export const LIMIT = 120 * HZ;
export const height = (floor: number) => (floor - 1) * 3;
export const stopTick = (floor: number) =>
  Math.ceil(Math.sqrt((2 * height(floor)) / G) * HZ);

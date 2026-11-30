import { HZ } from "./clock";
export const quietTicks = 0.75 * HZ;
export function bodyAtRest(h: {
  supported: boolean;
  spin: number;
  kneeSpeed: number;
  vx: number;
}) {
  return (
    h.supported &&
    Math.abs(h.spin) < 0.07 &&
    Math.abs(h.kneeSpeed) < 0.08 &&
    Math.abs(h.vx) < 0.05
  );
}

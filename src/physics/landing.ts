// A sagittal articulated fall after the soles catch the cabin. Distances use the
// 1.75 m suit. Hinge gravity is scaled for taller or shorter riders.
import { DT, G } from "./clock";

const kneeStop = Math.acos((0.078 - 0.07) / 0.415);
const thighStop = 1.36;
const torsoStop = 1.6;

// Feet stay planted: flex quickly to absorb the impact, then extend more slowly.
export const standUpTicks = 84;
export function recoveryKnee(age: number, speed: number) {
  const bendTicks = 23;
  const phase =
    age < bendTicks
      ? age / bendTicks
      : (standUpTicks - age) / (standUpTicks - bendTicks);
  const t = Math.max(0, Math.min(1, phase));
  return 0.1 + (0.72 + Math.min(0.44, speed * 0.055)) * t * t * (3 - 2 * t);
}

export function startLanding(speed: number, height: number) {
  // Angular momentum transferred through bent legs. Soft joints absorb part
  // of the impact, so even a high-speed contact resolves over several steps.
  const impulse = Math.sqrt(Math.max(0, speed) / (height / 1.75));
  return {
    shin: 0.1,
    thigh: 0.12,
    trunk: 0.09,
    forearm: 0.34,
    shinV: 1.32 * impulse,
    thighV: 0.97 * impulse,
    trunkV: 0.41 * impulse,
    armV: 0,
    scale: height / 1.75,
    kneeDown: false,
    elbowDown: false,
    palmDown: false,
    settled: false,
  };
}
export type Landing = ReturnType<typeof startLanding>;
export function landingGeometry(
  s: Pick<Landing, "shin" | "thigh" | "trunk" | "forearm">,
) {
  const kneeY = 0.07 + 0.415 * Math.cos(s.shin);
  const kneeZ = 0.415 * Math.sin(s.shin);
  const hipY = kneeY + 0.422 * Math.cos(s.thigh);
  const hipZ = kneeZ - 0.422 * Math.sin(s.thigh);
  const shoulderY =
    hipY + 0.452 * Math.cos(s.trunk) - 0.015 * Math.sin(s.trunk);
  const shoulderZ =
    hipZ + 0.452 * Math.sin(s.trunk) + 0.015 * Math.cos(s.trunk);
  const elbowY = Math.max(0.066, shoulderY - 0.232);
  const elbowZ =
    shoulderZ + Math.sqrt(Math.max(0, 0.245 ** 2 - (shoulderY - elbowY) ** 2));
  const palmY = Math.max(0.04, elbowY + 0.247 * Math.sin(s.forearm));
  const palmZ =
    elbowZ + Math.sqrt(Math.max(0, 0.247 ** 2 - (palmY - elbowY) ** 2));
  return {
    kneeY,
    kneeZ,
    hipY,
    hipZ,
    shoulderY,
    shoulderZ,
    elbowY,
    elbowZ,
    palmY,
    palmZ,
  };
}
export function advanceLanding(s: Landing) {
  if (s.settled) return;
  const g = G / s.scale;
  // Gravity torque about each supporting hinge, with viscous damping and
  // inelastic joint stops. The upstream contact transfers angular momentum.
  s.shinV += ((g / 0.415) * Math.sin(s.shin) - 2.4 * s.shinV) * DT;
  s.thighV += ((g / 0.422) * Math.sin(s.thigh) - 3 * s.thighV) * DT;
  s.trunkV += ((g / 0.452) * Math.sin(s.trunk) - 3.6 * s.trunkV) * DT;
  s.shin = Math.min(kneeStop, s.shin + s.shinV * DT);
  s.thigh = Math.min(thighStop, s.thigh + s.thighV * DT);
  if (s.shin >= kneeStop) {
    if (!s.kneeDown) s.trunkV += s.shinV * 0.32;
    s.kneeDown = true;
    s.shinV = 0;
  }
  if (s.thigh >= thighStop) s.thighV = 0;
  s.trunk = Math.min(torsoStop, s.trunk + s.trunkV * DT);
  if (s.trunk >= torsoStop) s.trunkV = 0;
  const { elbowY } = landingGeometry(s);
  if (s.kneeDown && elbowY <= 0.066) s.elbowDown = true;
  if (s.elbowDown && !s.palmDown) {
    s.armV += ((-g / 0.247) * Math.cos(s.forearm) - 2.2 * s.armV) * DT;
    const floorAngle = Math.asin((0.04 - elbowY) / 0.247);
    s.forearm = Math.max(floorAngle, s.forearm + s.armV * DT);
    if (s.forearm <= floorAngle) {
      s.palmDown = true;
      s.armV = 0;
    }
  }
  s.settled = s.palmDown && s.trunk === torsoStop && s.thigh === thighStop;
}

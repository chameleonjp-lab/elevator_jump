import type { Landing } from "./landing";
import { isAlive, effectiveRatio, type Cause } from "./contacts";
import type { Passenger } from "./passengers";
export function makeHuman(spec: Passenger, start: number, injury: number[]) {
  const x = [0, -0.76, 0.76][spec.slotId];
  return {
    ...spec,
    x,
    y: start,
    z: -0.42,
    vx: 0,
    vy: 0,
    tilt: 0,
    spin: 0,
    knee: 0,
    arm: 0,
    hip: 0,
    kneeSpeed: 0,
    attached: true,
    supported: true,
    supportId: null as number | null,
    spent: false,
    above: false,
    escaped: false,
    trackingFlight: false,
    longFlight: false,
    landingMotion: null as Landing | null,
    returnTick: -1000,
    footContactTick: null as number | null,
    contactSpeed: 0,
    hit: false,
    priorY: start,
    alive: isAlive(injury),
    injury: [...injury],
    raw: 0,
    largest: 0,
    cause: "none" as Cause,
    landing: 0,
    pose: "stand",
    lastImpact: -1000,
    launchTick: -1000,
    previousPose: "stand",
    poseTick: -1000,
  };
}
export type Human = ReturnType<typeof makeHuman>;
export function holdPose(h: Human, floor: number) {
  h.pose =
    effectiveRatio(h.injury) < 1 ? "crouch" : floor >= 30 ? "brace" : "stand";
  h.knee = h.pose === "crouch" ? 0.45 : 0.08;
  h.arm = h.pose === "brace" ? 0.85 : 0.16;
}
// Segment mass shares follow the same eighteen-part order used by injury records.
export const massShares = [
  0.07, 0.02, 0.18, 0.12, 0.09, 0.06, 0.03, 0.018, 0.012, 0.03, 0.018, 0.012,
  0.1, 0.055, 0.015, 0.1, 0.055, 0.015,
];
export function crownHeight(h: Human) {
  const knee = Math.max(0, Math.min(1.55, h.knee));
  const crouch = h.supported
    ? Math.min(
        0.51,
        0.72 * (1 - Math.cos(knee)) + (h.pose === "brace" ? 0.055 : 0),
      )
    : 0;
  const upright = h.heightM * (1 - crouch / 1.75);
  return Math.max(0.22, Math.cos(h.tilt) * upright);
}
/** An articulated body settling on its side may shift its feet until the head clears the wall. */
export function confineBody(h: Human, wallX: number) {
  const headX =
    h.x - Math.sin(h.tilt) * h.heightM * (1 - 0.09 * Math.min(1, h.knee));
  const edge = Math.abs(headX) - wallX;
  if (edge <= 0) return 0;
  const direction = Math.sign(headX);
  h.x -= direction * edge;
  const approach = Math.max(
    0,
    (h.vx - h.spin * h.heightM * Math.cos(h.tilt)) * direction,
  );
  h.spin *= 0.7;
  return approach;
}

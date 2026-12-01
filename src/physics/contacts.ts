export const healthyInjury = () => Array<number>(18).fill(0);
export const ratios = [1, 0.8, 0.6, 0.35] as const;
export function effectiveRatio(injury: number[]) {
  const worst = Math.max(injury[5] || 0, ...injury.slice(12), 0);
  return ratios[worst >= 70 ? 3 : worst >= 40 ? 2 : worst >= 15 ? 1 : 0];
}
export const severity = (v: number) =>
  v <= 0 ? 0 : v < 15 ? 1 : v < 45 ? 2 : v < 95 ? 3 : 4;
export const totalSeverity = (v: number[]) =>
  severity(v.reduce((a, b) => a + b, 0));
export type Cause =
  | "none"
  | "floor"
  | "return"
  | "ceiling"
  | "wall"
  | "passenger"
  | "debris";
const feet = [
  [12, 0.09],
  [13, 0.15],
  [14, 0.11],
  [15, 0.09],
  [16, 0.15],
  [17, 0.11],
  [4, 0.12],
  [5, 0.18],
];
const crown = [
  [0, 0.45],
  [1, 0.22],
  [2, 0.13],
  [5, 0.2],
];
const side = [
  [2, 0.19],
  [3, 0.08],
  [4, 0.12],
  [5, 0.11],
  [6, 0.12],
  [7, 0.09],
  [8, 0.04],
  [9, 0.12],
  [10, 0.09],
  [11, 0.04],
];
// The grip transfers part of an actual side impact into the two arm chains.
const grip = [
  [2, 0.12],
  [3, 0.04],
  [4, 0.08],
  [5, 0.08],
  [6, 0.11],
  [7, 0.11],
  [8, 0.12],
  [9, 0.11],
  [10, 0.11],
  [11, 0.12],
];
export function damage(
  injury: number[],
  excessSpeed: number,
  cause: Cause,
  gripping = false,
  scale = 1,
) {
  const raw = Math.max(0, excessSpeed) ** 2 * 1.5 * scale;
  const weights =
    cause === "floor" || cause === "return"
      ? feet
      : cause === "ceiling" || cause === "debris"
        ? crown
        : gripping
          ? grip
          : side;
  for (const [index, weight] of weights)
    injury[index] = Math.min(100, injury[index] + raw * weight);
  return raw;
}
export const isAlive = (v: number[]) =>
  v[0] < 95 && v[1] < 92 && v[5] < 96 && v.reduce((a, b) => a + b, 0) < 185;
/** Additional damage in a single fixed step under another supported body. */
export function compressionDamage(
  injury: number[],
  upperMass: number,
  lowerMass: number,
  dt: number,
  scale = 1,
) {
  const excessLoad = Math.max(0, upperMass / lowerMass - 0.35);
  return damage(
    injury,
    Math.sqrt((excessLoad * 9 * dt) / 1.5),
    "passenger",
    false,
    scale,
  );
}

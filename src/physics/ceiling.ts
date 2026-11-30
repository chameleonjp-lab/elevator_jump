/** A lightweight breakaway sheet consumes energy before a rigid collision is applied. */
export function roofContact(relativeSpeed: number, massKg: number) {
  const broken = 0.5 * massKg * relativeSpeed ** 2 >= 650;
  return {
    broken,
    loss: broken ? 0.42 + relativeSpeed * 0.005 : relativeSpeed * 1.06,
    injurySpeed: broken ? Math.min(6, relativeSpeed * 0.055) : relativeSpeed,
  };
}
/** The cabin can stop partway through a tick. Find which branch the head crossed. */
export function roofRelativeSpeed(
  gap: number,
  humanStartV: number,
  humanEndV: number,
  cabinStartV: number,
  movingSeconds: number,
  endsAtRoof: boolean,
): number | null {
  const closing = humanStartV - cabinStartV;
  if (
    movingSeconds > 0 &&
    gap >= -0.001 &&
    closing > 0 &&
    gap <= closing * movingSeconds + 0.000001
  )
    return closing;
  if (endsAtRoof && gap >= -0.001) return Math.max(0, humanEndV);
  return null;
}

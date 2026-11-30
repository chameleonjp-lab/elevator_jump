export const impulse = (forceN: number, q: number) =>
  Number.isFinite(forceN)
    ? Math.min(200000, Math.max(0, forceN)) * 0.12 * q
    : 0;
export function distributeImpulse(total: number, masses: number[]) {
  const mass = masses.reduce((a, b) => a + b, 0);
  return masses.map((m) => (total * m) / mass);
}

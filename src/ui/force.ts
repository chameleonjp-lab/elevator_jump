// The UI expresses force as the equivalent weight in kg under standard gravity.
const newtonsPerKg = 9.80665;
export const forceKg = (newtons: number) =>
  Math.round((newtons / newtonsPerKg) * 100) / 100;
export const maxForceKg = forceKg(200000);
export const forceNewtons = (kg: number) => Math.round(kg * newtonsPerKg);

// The UI expresses force as the equivalent weight in kg under standard gravity.
const newtonsPerKg = 9.80665;
export const forceKg = (newtons: number) =>
  Math.round((newtons / newtonsPerKg) * 100) / 100;
export const maxForceKg = forceKg(200000);
export const forceNewtons = (kg: number) => Math.round(kg * newtonsPerKg);

// Suggest a single, rounded step toward the reference; the next trial can
// refine it. Never suggest moving past the reference or outside the input range.
export function adjustmentKg(selected: number, reference: number) {
  const gap = forceKg(reference) - forceKg(selected);
  if (Math.abs(selected - reference) <= reference * 0.02) return 0;
  const half = Math.abs(gap) / 2;
  const unit = Math.max(0.01, 10 ** Math.floor(Math.log10(half || 0.01)));
  return (
    Math.sign(gap) *
    Number(Math.max(0.01, Math.round(half / unit) * unit).toFixed(2))
  );
}

// Shift the logarithmic origin so zero remains selectable.
const scaleKg = 100;
const extent = Math.log1p(maxForceKg / scaleKg);
export const guideTolerance = 0.25;
export const sliderPosition = (kg: number) =>
  (100 * Math.log1p(Math.min(maxForceKg, Math.max(0, kg)) / scaleKg)) / extent;
export const sliderKg = (position: number) =>
  Number((scaleKg * Math.expm1((position * extent) / 100)).toFixed(2));

export const displayKg = (kg: number) => Math.round(kg).toLocaleString("en-US");
export function readKg(text: string) {
  const value = text.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value)) return NaN;
  return Number(value.replaceAll(",", ""));
}

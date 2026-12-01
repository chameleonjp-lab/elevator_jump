type Rect = { left: number; top: number; right: number; bottom: number };
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

export function placeBalloon(
  el: HTMLElement,
  bounds: Rect,
  obstacles: Rect[],
  result: boolean,
) {
  if (el.hidden) return;
  el.style.maxWidth =
    Math.max(1, Math.min(480, bounds.right - bounds.left - 8)) + "px";
  const w = el.offsetWidth,
    h = el.offsetHeight,
    margin = 4;
  const width = Math.max(0, bounds.right - bounds.left - w - 2 * margin);
  const height = Math.max(0, bounds.bottom - bounds.top - h - 2 * margin);
  let best = Infinity;
  for (const fy of result
    ? [0, 0.25, 0.5, 0.75, 1]
    : [0.27, 0.22, 0.32, 0.16, 0.37, 0.10, 0.43, 0, 0.65, 0.8, 1]) {
    for (const fx of [0.5, 0, 1, 0.25, 0.75]) {
      const x = bounds.left + margin + fx * width,
        y = bounds.top + margin + fy * height;
      const rect = { left: x, top: y, right: x + w, bottom: y + h };
      const penalty = obstacles.reduce((sum, r) => sum + overlap(rect, r), 0);
      if (penalty >= best) continue;
      best = penalty;
      el.style.left = x - bounds.left + "px";
      el.style.top = y - bounds.top + "px";
      el.dataset.crowded = String(penalty > 0);
      if (!penalty) return;
    }
  }
}

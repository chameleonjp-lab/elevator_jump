// Overlapping rounded volumes follow the shins, pelvis, jacket and head as the
// person tips sideways. Offsets and radii are in metres on the 1.75 m model.
import { crownHeight, type Human } from "./human";

const sections = [
  [0.18, 0.18, 0.2, 0.22],
  [0.53, 0.22, 0.21, 0.3],
  [0.91, 0.24, 0.2, 0.25],
  [1.24, 0.3, 0.22, 0.28],
  [1.44, 0.29, 0.2, 0.18],
  [1.62, 0.13, 0.13, 0.13],
] as const;

function bodySections(h: Human) {
  const scale = h.heightM / 1.75;
  const sin = Math.sin(h.tilt),
    cos = Math.cos(h.tilt);
  const height = crownHeight(h) / Math.max(0.1, cos);
  return sections.map(([along, width, depth, halfHeight]) => {
    const distance = (along / 1.75) * height;
    return {
      x: h.x - sin * distance,
      y: h.y + cos * distance,
      rx: scale * Math.hypot(cos * width, sin * halfHeight),
      ry: scale * Math.hypot(sin * width, cos * halfHeight),
      rz: scale * depth,
    };
  });
}

// Previous pair corrections can push a third rider towards a wall. Limit the
// translation as part of each solve and spend the remaining correction in depth.
export function separateRiders(a: Human, b: Human, cabinY: number) {
  if (
    Math.abs(a.z - b.z) > 0.52 ||
    Math.abs(a.y - b.y) > Math.max(a.heightM, b.heightM) + 0.08
  )
    return null;
  if (
    Math.abs(a.x - b.x) >
    0.7 +
      Math.abs(Math.sin(a.tilt)) * a.heightM +
      Math.abs(Math.sin(b.tilt)) * b.heightM
  )
    return null;
  const left = bodySections(a),
    right = bodySections(b);
  let overlap = 0,
    nx = 0,
    nz = 0,
    reachA = 0,
    reachB = 0;
  for (const u of left)
    for (const v of right) {
      const dy = (v.y - u.y) / (u.ry + v.ry);
      if (Math.abs(dy) >= 1) continue;
      const dx = v.x - u.x,
        dz = b.z - a.z;
      const rx = u.rx + v.rx,
        rz = u.rz + v.rz;
      const length = Math.hypot(dx / rx, dz / rz),
        section = Math.sqrt(1 - dy * dy);
      if (length >= section) continue;
      const gx = dx / (rx * rx),
        gz = dz / (rz * rz),
        grad = Math.hypot(gx, gz);
      const penetration =
        (section - length) * (grad > 1e-8 ? length / grad : Math.min(rx, rz));
      if (penetration <= overlap) continue;
      overlap = penetration;
      nx = grad > 1e-8 ? gx / grad : 0;
      nz = grad > 1e-8 ? gz / grad : a.slotId < b.slotId ? 1 : -1;
      reachA = u.y - a.y;
      reachB = v.y - b.y;
    }
  if (!overlap) return null;
  function bounds(h: Human) {
    const wall = h.y - cabinY >= 2.45 ? 1.42 : 1.05;
    const offset =
      Math.sin(h.tilt) * h.heightM * (1 - 0.09 * Math.min(1, h.knee));
    return [Math.max(-wall, -wall + offset), Math.min(wall, wall + offset)];
  }
  const [aMin, aMax] = bounds(a),
    [bMin, bMax] = bounds(b);
  const share = b.massKg / (a.massKg + b.massKg);
  const ax = a.x,
    bx = b.x;
  const clamp = (v: number, min: number, max: number) =>
    Math.max(min, Math.min(max, v));
  a.x = clamp(ax - nx * overlap * share, aMin, aMax);
  b.x = clamp(bx + nx * overlap + (a.x - ax), bMin, bMax);
  a.x = clamp(ax - nx * overlap + (b.x - bx), aMin, aMax);
  const missing = Math.max(
    0,
    Math.abs(nx * overlap) - Math.abs(b.x - bx - (a.x - ax)),
  );
  const depth =
    nz * overlap +
    (Math.sign(b.z - a.z) || Math.sign(b.slotId - a.slotId)) * missing;
  const az = a.z,
    bz = b.z;
  a.z = clamp(az - depth * share, -0.51, 0.56);
  b.z = clamp(bz + depth + (a.z - az), -0.51, 0.56);
  a.z = clamp(az - depth + (b.z - bz), -0.51, 0.56);
  return {
    nx,
    approach: Math.max(
      0,
      (a.vx - b.vx - a.spin * reachA + b.spin * reachB) * nx,
    ),
  };
}

import { DT, G, HZ } from "./clock";
import { GEOMETRY } from "./elevator";

export const maxLandingTicks = 3 * HZ;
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

// Cabin-space joint centres, in metres. Bone lengths constrain a passive body;
// no joint has a target pose, a planted foot, or a prescribed contact order.
export type Point = { x: number; y: number; z: number };
const bind = {
  hipL: [.108, .902, -.016, .12, 7], hipR: [-.108, .902, -.016, .12, 7],
  shoulderL: [.186, 1.358, .011, .115, 6], shoulderR: [-.186, 1.358, .011, .115, 6],
  head: [0, 1.64, .055, .125, 5],
  kneeL: [.152, .483, .019, .078, 4], kneeR: [-.152, .483, .019, .078, 4],
  footL: [.191, .07, .009, .07, 2], footR: [-.191, .07, .009, .07, 2],
  toeL: [.19, .045, .17, .04, 1], toeR: [-.19, .045, .17, .04, 1],
  elbowL: [.352, 1.169, .008, .07, 2], elbowR: [-.352, 1.169, .008, .07, 2],
  handL: [.484, 1.044, .194, .055, 1], handR: [-.484, 1.044, .194, .055, 1],
} as const;
export type Joint = keyof typeof bind;
const names = Object.keys(bind) as Joint[];
export type LandingPose = Record<Joint, Point>;
type Particle = Point & { oldX: number; oldY: number; oldZ: number; r: number; invMass: number };
export type LandingBody = Point & { radius: number };
type Impact = Point & {
  speed: number; height: number; vx: number; tilt: number; spin: number;
  knee: number; gripping: boolean;
};
function bindDistance(a: Joint, b: Joint) {
  return Math.hypot(bind[a][0]-bind[b][0], bind[a][1]-bind[b][1], bind[a][2]-bind[b][2]);
}
export function startLanding(hit: Impact) {
  const scale = hit.height / 1.75;
  const points = {} as Record<Joint, Particle>;
  const bend = hit.gripping ? .91 : Math.min(1.15, Math.max(.14, hit.knee));
  const dip = .83 * (1 - Math.cos(bend));
  const roll = hit.tilt;
  const residualSpeed = hit.speed / (1 + hit.speed / 18);
  for (const name of names) {
    const [bx, by, bz, radius, mass] = bind[name];
    let x: number = bx, y: number = by, z: number = bz;
    if (name.startsWith("knee")) {
      y -= dip / 2;
      z += .41 * Math.sin(bend);
    } else if (!name.startsWith("foot") && !name.startsWith("toe")) {
      y -= dip;
      if (name.startsWith("elbow") || name.startsWith("hand")) {
        const sign = Math.sign(x);
        const hand = name.startsWith("hand");
        x = sign * (hand ? .32 : .37);
        y = hand ? (hit.gripping ? .98 / scale : 1.03 - dip) : 1.13 - dip;
        z = hit.gripping ? (hand ? (GEOMETRY.railZ - hit.z) / scale : -.24) : (hand ? .20 : .04);
      }
    }
    const px = (x * Math.cos(roll) - y * Math.sin(roll)) * scale;
    const py = (x * Math.sin(roll) + y * Math.cos(roll)) * scale;
    const p = { x: hit.x + px, y: hit.y + Math.max(radius * scale, py),
      z: hit.z + z * scale, r: radius * scale, invMass: 1 / mass };
    // The floor dissipates the normal impulse. The residual downward momentum
    // and the measured spin act at each joint's own lever arm.
    points[name] = { ...p, oldX: p.x - (hit.vx - hit.spin * py) * DT,
      oldY: p.y - (hit.spin * px - residualSpeed) * DT, oldZ: p.z };
  }
  const links: { a: Particle; b: Particle; min: number; max: number }[] = [];
  function link(a: Joint, b: Joint, min = 1, max = 1) {
    const length = bindDistance(a,b) * scale;
    links.push({ a: points[a], b: points[b], min: length * min, max: length * max });
  }
  link("hipL","hipR"); link("shoulderL","shoulderR");
  link("hipL","shoulderL"); link("hipR","shoulderR");
  link("hipL","shoulderR"); link("hipR","shoulderL");
  link("head","shoulderL"); link("head","shoulderR"); link("head","hipL",.93,1.02);
  for (const s of ["L","R"] as const) {
    link(`hip${s}`,`knee${s}`); link(`knee${s}`,`foot${s}`); link(`foot${s}`,`toe${s}`);
    link(`shoulder${s}`,`elbow${s}`); link(`elbow${s}`,`hand${s}`);
    // Minimum separations limit joint compression without holding the body upright.
    link(`hip${s}`,`foot${s}`,.30,1.02); link(`knee${s}`,`toe${s}`,.75,1.16);
    link(`shoulder${s}`,`hand${s}`,.26,1.12);
  }
  return { points, particles: Object.values(points), links, moving: true };
}
export type Landing = ReturnType<typeof startLanding>;

export function landingPose(state: Landing): LandingPose {
  const pose = {} as LandingPose;
  for (const key of names) {
    const { x, y, z } = state.points[key];
    pose[key] = { x, y, z };
  }
  return pose;
}

export function advanceLanding(state: Landing, bodies: readonly LandingBody[] = []) {
  for (const p of state.particles) {
    const grounded = p.y <= p.r + .002;
    const friction = grounded ? .73 : .997;
    const dx = (p.x - p.oldX) * friction, dz = (p.z - p.oldZ) * friction;
    const dy = (p.y - p.oldY) * .997 - G * DT * DT;
    p.oldX = p.x; p.oldY = p.y; p.oldZ = p.z;
    p.x += dx; p.y += dy; p.z += dz;
  }
  for (let pass = 0; pass < 6; pass++) {
    for (const {a,b,min,max} of state.links) {
      const dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z;
      const length = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (length < 1e-9 || (length >= min && length <= max)) continue;
      const correction = (length - Math.max(min, Math.min(max, length))) / (length * (a.invMass + b.invMass));
      const wa = correction * a.invMass, wb = correction * b.invMass;
      a.x += dx * wa; a.y += dy * wa; a.z += dz * wa;
      b.x -= dx * wb; b.y -= dy * wb; b.z -= dz * wb;
    }
    for (const p of state.particles) {
      for (const body of bodies) {
        const dx = p.x-body.x, dy = p.y-body.y, dz = p.z-body.z, r = p.r+body.radius;
        const sq = dx*dx+dy*dy+dz*dz;
        if (sq >= r*r) continue;
        if (sq < 1e-12) p.y += r;
        else {
          const push = r / Math.sqrt(sq) - 1;
          p.x += dx*push; p.y += dy*push; p.z += dz*push;
        }
      }
      p.x = Math.max(-GEOMETRY.width/2+p.r, Math.min(GEOMETRY.width/2-p.r, p.x));
      p.z = Math.max(-GEOMETRY.depth/2+p.r, Math.min(GEOMETRY.depth/2-p.r, p.z));
      p.y = Math.max(p.r, p.y);
    }
  }
  const still = (.09 * DT) ** 2;
  state.moving = state.particles.some(p => (p.x-p.oldX)**2 + (p.y-p.oldY)**2 + (p.z-p.oldZ)**2 > still);
}

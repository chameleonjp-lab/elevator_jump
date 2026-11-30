import { Bone, Object3D, Vector3 } from "three";

type Volume = { center: Vector3; radius: number };
type Chain = { a: Bone; b: Bone; samples: Volume[]; offset: number };
export function riderHull(root: Object3D, bone: (name: string) => Bone) {
  const scale = () => root.scale.x;
  const chains: Chain[] = [];
  function segment(
    a: string,
    b: string,
    radius: number,
    count: number,
    offset = 0,
  ) {
    const samples = Array.from({ length: count }, () => ({
      center: new Vector3(),
      radius,
    }));
    chains.push({ a: bone(a), b: bone(b), samples, offset });
  }
  segment("Neck", "Head", 0.097, 2, 0.03);
  segment("Hips", "Chest", 0.154, 4, 0.025);
  for (const side of ["l", "r"]) {
    segment("Clavicle_" + side, "UpperArm_" + side, 0.09, 3);
    segment("UpperArm_" + side, "Forearm_" + side, 0.07, 4);
    segment("Forearm_" + side, "Hand_" + side, 0.051, 4);
    segment("Hand_" + side, "Finger3_3_" + side, 0.032, 4);
    segment("Thigh_" + side, "Shin_" + side, 0.086, 5);
    segment("Shin_" + side, "Foot_" + side, 0.066, 5);
  }
  const all = chains.flatMap((c) => c.samples),
    start = new Vector3(),
    end = new Vector3();
  let zmin = 0,
    zmax = 0,
    xmin = 0,
    xmax = 0;
  return {
    root,
    all,
    scale,
    update() {
      root.updateWorldMatrix(true, true);
      zmin = xmin = Infinity;
      zmax = xmax = -Infinity;
      for (const { a, b, samples, offset } of chains) {
        start.setFromMatrixPosition(a.matrixWorld);
        end.setFromMatrixPosition(b.matrixWorld);
        for (const [i, v] of samples.entries()) {
          v.center.lerpVectors(start, end, i / (samples.length - 1));
          v.center.z += offset * scale();
          xmin = Math.min(xmin, v.center.x - v.radius * scale());
          xmax = Math.max(xmax, v.center.x + v.radius * scale());
          zmin = Math.min(zmin, v.center.z - v.radius * scale());
          zmax = Math.max(zmax, v.center.z + v.radius * scale());
        }
      }
    },
    get minX() {
      return xmin;
    },
    get maxX() {
      return xmax;
    },
    get minZ() {
      return zmin;
    },
    get maxZ() {
      return zmax;
    },
  };
}
type Hull = ReturnType<typeof riderHull>;

// The physics moves the bodies. Resolve the smaller, pose-dependent intersections
// of sleeves, hands and trousers in depth without changing the recorded trajectory.
export function fitRiderPoses(
  riders: readonly { hull: Hull; gripping: boolean }[],
) {
  if (riders.length < 2) return;
  for (const { hull } of riders) hull.update();
  const dz = riders.map(() => 0);
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 0; i < riders.length; i++)
      for (let j = i + 1; j < riders.length; j++) {
        const a = riders[i].hull,
          b = riders[j].hull;
        if (
          Math.abs(a.root.position.y - b.root.position.y) > 2.15 ||
          a.maxX < b.minX ||
          b.maxX < a.minX ||
          a.maxZ + dz[i] < b.minZ + dz[j] ||
          b.maxZ + dz[j] < a.minZ + dz[i]
        )
          continue;
        const sa = a.scale(),
          sb = b.scale();
        const sign =
          b.root.position.z + dz[j] >= a.root.position.z + dz[i] ? 1 : -1;
        let travel = 0;
        for (const u of a.all)
          for (const v of b.all) {
            const r = u.radius * sa + v.radius * sb;
            const dx = v.center.x - u.center.x,
              dy = v.center.y - u.center.y;
            const gap = r * r - dx * dx - dy * dy;
            if (gap <= 0) continue;
            const depth = (v.center.z + dz[j] - u.center.z - dz[i]) * sign;
            if (depth * depth < gap)
              travel = Math.max(travel, Math.sqrt(gap) - depth);
          }
        if (travel < 0.001) continue;
        const rear = sign === 1 ? i : j,
          front = sign === 1 ? j : i;
        // Keep the rear rider in front of the rail and give a braced hand priority.
        const roomBack = Math.max(0, riders[rear].hull.minZ + dz[rear] + 0.79);
        const roomFront = Math.max(
          0,
          0.94 - riders[front].hull.maxZ - dz[front],
        );
        const share = riders[rear].gripping
          ? 0
          : riders[front].gripping
            ? 1
            : 0.5;
        const forward = Math.min(
          roomFront,
          travel - Math.min(roomBack, travel * share),
        );
        dz[front] += forward;
        dz[rear] -= Math.min(roomBack, travel - forward);
        changed = true;
      }
    if (!changed) break;
  }
  riders.forEach(({ hull }, i) => {
    hull.root.position.z += dz[i];
  });
}

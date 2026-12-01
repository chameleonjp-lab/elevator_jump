import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createSubject } from "../../src/render/subject";
import { fitRiderPoses } from "../../src/render/rider-contact";
import {
  createSimulation,
  generatePassengers,
  getReference,
  healthyInjury,
} from "../../src/physics/session";

type Subject = ReturnType<typeof createSubject>;
type Frame = ReturnType<ReturnType<typeof createSimulation>["frame"]>;

// Sample the actual deformed triangles on a 2 cm front-view grid. Each material
// gets its own depth interval so the gap between the shirt and a hand stays empty.
function surfaceColumns(s: Subject, base: number) {
  let lowest = Infinity;
  const columns = new Map<string, [number, number][]>();
  s.root.updateMatrixWorld(true);
  s.root.traverse((node) => {
    if (!(node instanceof T.SkinnedMesh)) return;
    const attr = node.geometry.getAttribute("position"),
      idx = node.geometry.index!;
    const vertices = Array.from({ length: attr.count }, (_, i) => {
      const p = node.localToWorld(node.getVertexPosition(i, new T.Vector3()));
      lowest = Math.min(lowest, p.y);
      p.x *= 50;
      p.y = (p.y - base) * 50;
      return p;
    });
    const layer = new Map<string, [number, number]>();
    for (let i = 0; i < idx.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => vertices[idx.getX(i + j)]);
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (Math.abs(area) < 1e-8) continue;
      for (
        let x = Math.ceil(Math.min(a.x, b.x, c.x));
        x <= Math.max(a.x, b.x, c.x);
        x++
      )
        for (
          let y = Math.ceil(Math.min(a.y, b.y, c.y));
          y <= Math.max(a.y, b.y, c.y);
          y++
        ) {
          const u = ((x - a.x) * (c.y - a.y) - (y - a.y) * (c.x - a.x)) / area;
          const v = ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = a.z + u * (b.z - a.z) + v * (c.z - a.z),
            key = x + "," + y,
            prior = layer.get(key);
          if (prior) {
            prior[0] = Math.min(prior[0], z);
            prior[1] = Math.max(prior[1], z);
          } else layer.set(key, [z, z]);
        }
    }
    for (const [k, value] of layer) {
      if (columns.has(k)) columns.get(k)!.push(value);
      else columns.set(k, [value]);
    }
  });
  return { columns, lowest };
}

export function crowdFrames() {
  const floor = 103,
    injury = healthyInjury(),
    ref = getReference(floor, injury, 3);
  const sim = createSimulation({
    floor,
    injury,
    forceN: ref.forceN,
    hardOccupants: 3,
    passengers: generatePassengers(11, 1, 3, floor, 3),
  });
  const frames: Frame[] = [];
  while (!sim.closed) {
    if (sim.tick === ref.tick) sim.jump();
    sim.step();
    if (sim.tick % 4 === 0 || sim.closed) frames.push(sim.frame());
  }
  return frames;
}
export async function measureRiders() {
  const loader = new GLTFLoader();
  const [full, low] = await Promise.all(
    ["subject", "subject-low"].map((n) =>
      loader.loadAsync(import.meta.env.BASE_URL + "models/" + n + ".glb"),
    ),
  );
  const subjects = [
    createSubject(full.scene, 0),
    createSubject(low.scene, 1),
    createSubject(low.scene, 2),
  ];
  const frames = crowdFrames(),
    contact =
      frames.find((f) => f.events.includes("passenger")) ??
      frames.find((f) => f.tick >= f.stopTick)!;
  const selected = [
    frames[0],
    ...[-20, -12, -4, 0, 4, 8, 16, 24, 40, 60, 90, 140].map(
      (d) => frames.find((f) => f.tick >= contact.tick + d) ?? frames.at(-1)!,
    ),
    frames.at(-1)!,
  ];
  const samples = [];
  for (const frame of new Set(selected)) {
    frame.people.forEach((p, i) =>
      subjects[i].draw(p, frame.cabinY, frame.tick, frame.people.length),
    );
    fitRiderPoses(
      subjects.map((s, i) => ({
        hull: s.hull,
        gripping: frame.people[i].grippingRail,
      })),
    );
    const layers = subjects.map((s) =>
      surfaceColumns(s, frame.people[0].y - frame.cabinY),
    );
    let maxDepth = 0,
      overlapColumns = 0;
    for (let i = 0; i < layers.length; i++)
      for (let j = i + 1; j < layers.length; j++) {
        for (const [k, left] of layers[i].columns) {
          const right = layers[j].columns.get(k);
          if (!right) continue;
          let depth = 0;
          for (const a of left)
            for (const b of right)
              depth = Math.max(
                depth,
                Math.min(a[1], b[1]) - Math.max(a[0], b[0]),
              );
          if (depth > 0.001) overlapColumns++;
          maxDepth = Math.max(maxDepth, depth);
        }
      }
    samples.push({
      tick: frame.tick,
      poses: frame.people.map((p) => p.pose),
      maxDepth,
      overlapColumns,
      minHeight: Math.min(...layers.map((layer) => layer.lowest)),
    });
  }
  subjects.forEach((s) => s.dispose());
  return { floor: 103, seed: 11, gridMetres: 0.02, samples };
}

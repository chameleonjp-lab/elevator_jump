import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createSubject } from "../../src/render/subject";

async function loadGeometry(name: string) {
  // The actual distributed skin, weights and joints. A headless unit test only
  // needs the geometry, so skip decoding the images and keep material names.
  const glb = await readFile(
    new URL("../../public/models/" + name + ".glb", import.meta.url),
  );
  const end = 20 + glb.readUInt32LE(12);
  const model = JSON.parse(glb.toString("utf8", 20, end));
  for (const material of model.materials)
    delete material.pbrMetallicRoughness?.baseColorTexture;
  const json = Buffer.from(JSON.stringify(model));
  const padded = Math.ceil(json.length / 4) * 4;
  const blob = Buffer.alloc(20 + padded + glb.length - end, 0x20);
  glb.copy(blob, 0, 0, 20);
  blob.writeUInt32LE(blob.length, 8);
  blob.writeUInt32LE(padded, 12);
  json.copy(blob, 20);
  glb.copy(blob, 20 + padded, end);
  return (
    await new GLTFLoader().parseAsync(
      blob.buffer.slice(
        blob.byteOffset,
        blob.byteOffset + blob.byteLength,
      ) as ArrayBuffer,
      "",
    )
  ).scene;
}

it.each(["subject", "subject-low"])(
  "keeps healthy hinges on their side of the bend plane and reproduces local injury on %s",
  async (name) => {
    const subject = createSubject(await loadGeometry(name), 0);
    const point = (n: string) =>
      subject.root.getObjectByName(n)!.getWorldPosition(new Vector3());
    const bend = (names: string[], side: string) => {
      const [start, middle, end] = names.map((n) => point(n + "_" + side));
      const axis = end.sub(start).normalize(),
        offset = middle.sub(start);
      return offset.addScaledVector(axis, -offset.dot(axis)).normalize();
    };
    try {
      for (const [part, names] of [
        [13, ["Thigh", "Shin", "Foot"]],
        [7, ["UpperArm", "Forearm", "Hand"]],
      ] as const) {
        function sample(damage: number) {
          const injury = Array<number>(18).fill(0);
          injury[part] = damage;
          subject.draw(
            {
              x: 0,
              y: 0,
              z: -0.42,
              tilt: 0,
              pose: "crouch",
              knee: 0.95,
              arm: 0.3,
              hip: 0.3,
              heightM: 1.75,
              injury,
            },
            0,
            75,
          );
          return ["l", "r"].map((side) => bend([...names], side));
        }
        const healthy = sample(0),
          mild = sample(12),
          severe = sample(95);
        expect(healthy[0].dot(mild[0])).toBeGreaterThan(0.96);
        expect(healthy[0].dot(severe[0])).toBeLessThan(-0.72);
        expect(healthy[1].dot(severe[1])).toBeGreaterThan(0.9);
        const replay = sample(0);
        expect(replay[0].distanceTo(healthy[0])).toBeLessThan(1e-6);
      }
    } finally {
      subject.dispose();
    }
  },
);

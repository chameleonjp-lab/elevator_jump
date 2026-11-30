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

it.each(["subject", "subject-low"])(
  "plants the feet, lowers the pelvis and swings both arms on %s",
  async (name) => {
    const subject = createSubject(await loadGeometry(name), 0);
    const base = {
      x: 0,
      y: 0,
      z: -0.42,
      heightM: 1.75,
      tilt: 0,
      pose: "stand",
      knee: 0.08,
    };
    function pose(load: number, age: number) {
      subject.draw(
        { ...base, load, launchAge: age, pose: age < 40 ? "jump" : "stand" },
        0,
        0,
      );
      const at = (n: string) =>
        subject.root.getObjectByName(n)!.getWorldPosition(new Vector3());
      return {
        hips: at("Hips"),
        knee: at("Shin_l"),
        foot: at("Foot_l"),
        hands: [at("Hand_l"), at("Hand_r")],
      };
    }
    try {
      const standing = pose(0, 1000),
        crouched = pose(1, 1000),
        takeoff = pose(1, 18);
      expect(standing.hips.y - crouched.hips.y).toBeGreaterThan(0.27);
      expect(crouched.knee.z - standing.knee.z).toBeGreaterThan(0.12);
      expect(crouched.foot.distanceTo(standing.foot)).toBeLessThan(0.025);
      expect(takeoff.hips.y - crouched.hips.y).toBeGreaterThan(0.27);
      for (let i = 0; i < 2; i++) {
        expect(takeoff.hands[i].y - crouched.hands[i].y).toBeGreaterThan(0.5);
        expect(takeoff.hands[i].z - crouched.hands[i].z).toBeGreaterThan(0.23);
      }
    } finally {
      subject.dispose();
    }
  },
);

it.each(["subject", "subject-low"])(
  "keeps each rider moving through ascent, apex and descent on %s",
  async (name) => {
    const template = await loadGeometry(name);
    for (const index of [0, 1, 2]) {
      const rider = createSubject(template, index);
      const base = {
        x: 0,
        y: 20,
        z: -0.42,
        tilt: 0,
        heightM: 1.75,
        pose: "jump",
        launchAge: 90,
      };
      const joints = ["Chest", "Head", "Hand_l", "Hand_r", "Foot_l", "Foot_r"];
      const snapshot = (time: number, verticalSpeed: number) => {
        rider.draw(
          { ...base, verticalSpeed, pose: verticalSpeed < 0 ? "fall" : "jump" },
          0,
          time,
        );
        return joints.map((n) =>
          rider.root.getObjectByName(n)!.getWorldPosition(new Vector3()),
        );
      };
      const up = snapshot(90, 23),
        peak = snapshot(160, 0),
        down = snapshot(225, -24);
      for (const i of [2, 3, 4, 5]) {
        expect(up[i].distanceTo(peak[i])).toBeGreaterThan(0.025);
        expect(down[i].distanceTo(peak[i])).toBeGreaterThan(0.025);
      }
      const replay = snapshot(160, 0);
      expect(replay.every((v, i) => v.distanceTo(peak[i]) < 1e-7)).toBe(true);
      rider.dispose();
    }
  },
);

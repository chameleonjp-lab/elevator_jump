import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { MathUtils, Object3D, Quaternion, SkinnedMesh, Vector3 } from "three";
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

function jacketMesh(root: Object3D) {
  const wool = root.getObjectsByProperty("isSkinnedMesh", true).find(
    (mesh) => mesh instanceof SkinnedMesh && mesh.material.name === "Suit wool",
  );
  if (!(wool instanceof SkinnedMesh)) throw Error("Missing suit mesh");
  return wool;
}

// Upper silhouette at equally spaced cross sections of the posed jacket.
// Intersect edges so the compact mesh is measured between its vertices too.
function shoulderOutline(mesh: SkinnedMesh, neck: Vector3, align: Quaternion, sign: number) {
  const geometry = mesh.geometry, indices = geometry.index!;
  const projected = Array.from({ length: geometry.getAttribute("position").count }, (_, i) =>
    mesh.localToWorld(mesh.getVertexPosition(i, new Vector3())).sub(neck).applyQuaternion(align));
  const first = .085, spacing = .010;
  const heights = Array<number>(13).fill(-Infinity);
  for (let t = 0; t < indices.count; t += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const a = projected[indices.getX(t + corner)], b = projected[indices.getX(t + (corner + 1) % 3)];
      const ax = sign * a.x, bx = sign * b.x;
      if (Math.abs(ax - bx) < 1e-8) continue;
      const lo = Math.max(0, Math.ceil((Math.min(ax, bx) - first) / spacing));
      const hi = Math.min(heights.length - 1, Math.floor((Math.max(ax, bx) - first) / spacing));
      for (let i = lo; i <= hi; i++) {
        const weight = (first + i * spacing - ax) / (bx - ax);
        heights[i] = Math.max(heights[i], MathUtils.lerp(a.y, b.y, weight));
      }
    }
  }
  return heights;
}

it.each(["subject", "subject-low"])("keeps a full shoulder from collar to raised sleeve on %s", async name => {
  const rider = createSubject(await loadGeometry(name), 0);
  try {
    const wool = jacketMesh(rider.root);
    const chest = rider.root.getObjectByName("Chest")!;
    const chestRest = chest.getWorldQuaternion(new Quaternion());
    for (const [side, sign, peak] of [["r", -1, 12.25], ["l", 1, 12.75]] as const) {
      for (const time of [peak - .10, peak, peak + .10]) {
        rider.dance(time);
        rider.root.updateMatrixWorld(true);
        const neck = rider.root.getObjectByName("Neck")!.getWorldPosition(new Vector3());
        const hand = rider.root.getObjectByName("Hand_" + side)!.getWorldPosition(new Vector3());
        expect(hand.y - neck.y).toBeGreaterThan(.15);
        const align = chestRest.clone().multiply(chest.getWorldQuaternion(new Quaternion()).invert());
        const heights = shoulderOutline(wool, neck, align, sign);
        expect(heights.every(Number.isFinite)).toBe(true);
        // The old raised shoulder dipped almost 4 cm below the collar-side
        // sample and then jumped more than 10 cm at the edge of the sleeve.
        expect(Math.min(...heights)).toBeGreaterThan(heights[0] - .012);
        for (let i = 1; i < heights.length; i++)
          expect(Math.abs(heights[i] - heights[i - 1])).toBeLessThan(.045);
      }
    }
  } finally {
    rider.dispose();
  }
});

it.each(["subject", "subject-low"])(
  "keeps the jacket underarms from stretching into spikes on %s",
  async (name) => {
    const rider = createSubject(await loadGeometry(name), 0);
    try {
      const wool = jacketMesh(rider.root);
      const position = wool.geometry.getAttribute("position");
      const triangles = wool.geometry.index!;
      const rest = Array.from({ length: position.count }, (_, i) =>
        new Vector3().fromBufferAttribute(position, i));
      const edges: { a: number; b: number; length: number }[] = [];
      for (let t = 0; t < triangles.count; t += 3) {
        for (let j = 0; j < 3; j++) {
          const a = triangles.getX(t + j), b = triangles.getX(t + (j + 1) % 3);
          const mid = rest[a].clone().lerp(rest[b], .5);
          if (Math.abs(mid.x) >= .115 && Math.abs(mid.x) <= .31 && mid.y >= 1.20 && mid.y <= 1.47)
            edges.push({ a, b, length: rest[a].distanceTo(rest[b]) });
        }
      }
      expect(edges.length).toBeGreaterThan(0);

      function checkSleeves() {
        rider.root.updateMatrixWorld(true);
        const posed = rest.map((_, i) => wool.getVertexPosition(i, new Vector3()));
        const maxStretch = edges.reduce((max, { a, b, length }) =>
          Math.max(max, posed[a].distanceTo(posed[b]) - length), 0);
        // In the old suit a single edge gained 9–20 cm, pulling a triangle out of the armpit.
        expect(maxStretch).toBeLessThan(.060);
      }

      const base = { x: 0, y: 0, z: -.42, tilt: 0, heightM: 1.75, knee: .08, arm: .16 };
      for (const frame of [
        { ...base, pose: "stand" }, { ...base, pose: "brace", grippingRail: true },
        { ...base, pose: "jump", launchAge: 17 },
        { ...base, pose: "fall", y: 15, trackingFlight: true, longFlight: true, relativeSpeed: -30 },
      ]) {
        rider.draw(frame, 0, 30);
        checkSleeves();
      }
      for (const time of [.25, 4.25, 8.25, 12.25, 12.75]) {
        rider.dance(time);
        checkSleeves();
      }
    } finally {
      rider.dispose();
    }
  },
);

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

it.each(["subject", "subject-low"])(
  "reaches the rail and maps the passive joints onto both sides of %s",
  async (name) => {
    const { startLanding, advanceLanding, landingPose } = await import(
      "../../src/physics/landing"
    );
    const template = await loadGeometry(name);
    for (const [index, x, heightM, count] of [
      [0, 0, 1.75, 1],
      [0, 0, 1.75, 3],
      [1, -0.76, 1.57, 2],
      [2, 0.76, 1.88, 3],
    ]) {
      const rider = createSubject(template, index);
      const point = (joint: string) =>
        rider.root.getObjectByName(joint)!.getWorldPosition(new Vector3());
      const base = { x, y: 0, z: -0.42, heightM, tilt: 0, pose: "brace" };
      const neutralWrist = (side: string) =>
        template.getObjectByName("Hand_" + side)!.quaternion.clone().invert();

      for (const load of [0, 1]) {
        rider.draw({ ...base, load }, 0, 120, count);
        if (index === 0 && count === 1 && load === 1) {
          expect(point("Hips").y).toBeGreaterThan(0.54);
          for (const side of ["l", "r"]) {
            const hip = point("Thigh_" + side), knee = point("Shin_" + side);
            const foot = point("Foot_" + side), shoulder = point("UpperArm_" + side);
            const elbow = point("Forearm_" + side), hand = point("Hand_" + side);
            expect(knee.z).toBeGreaterThan(Math.max(hip.z, foot.z));
            expect(foot.y).toBeCloseTo(0.07, 2);
            expect(elbow.y).toBeLessThan(shoulder.y);
            expect(elbow.z).toBeLessThan(shoulder.z);
            expect(hand.z).toBeLessThan(elbow.z);
          }
        }
        for (const side of ["l", "r"]) {
          const wrist = point("Hand_" + side),
            shoulder = point("UpperArm_" + side);
          const forward = new Vector3(0, 0, 1).applyQuaternion(
            rider.root.quaternion,
          );
          expect(wrist.clone().sub(shoulder).dot(forward)).toBeLessThan(-0.14);
          const knuckle = point("Finger3_1_" + side);
          expect((knuckle.x - x) * (side === "l" ? 1 : -1)).toBeGreaterThan(
            0.2,
          );
          const elbow = point("Forearm_" + side);
          const upper = elbow.clone().sub(shoulder), forearm = wrist.clone().sub(elbow);
          const elbowAngle = 180 - MathUtils.radToDeg(upper.angleTo(forearm));
          expect(elbowAngle).toBeGreaterThan(count === 1 ? 150 : 120);
          expect(elbowAngle).toBeLessThan(174);
          expect(MathUtils.radToDeg(forearm.angleTo(knuckle.clone().sub(wrist)))).toBeLessThan(45);
          const wristTurn = rider.root.getObjectByName("Hand_" + side)!.quaternion.clone()
            .multiply(neutralWrist(side));
          const twist = 2 * Math.atan2(Math.abs(wristTurn.y), Math.abs(wristTurn.w));
          expect(MathUtils.radToDeg(twist)).toBeLessThan(22);
          // The knuckles stay directly over the bar through the takeoff dip.
          expect(Math.hypot(knuckle.y - 0.98, knuckle.z + 0.83)).toBeLessThan(0.06);
          if (count === 1) {
            const sign = side === "l" ? 1 : -1;
            expect(sign * upper.x).toBeGreaterThan(0.14);
            expect(sign * forearm.x).toBeGreaterThan(0.16);
          }
        }
      }
      rider.draw(
        {
          ...base,
          pose: "jump",
          previousPose: "brace",
          poseAge: 14,
          launchAge: 14,
          railReleaseAge: 14,
          grippingRail: false,
          y: 0.47,
        },
        0,
        134,
        count,
      );
      for (const side of ["l", "r"])
        expect(point("Finger3_2_" + side).z + 0.83).toBeGreaterThan(0.15);
      const state = startLanding({ x, y:0, z:base.z, height:heightM, speed:30,
        vx:.5, tilt:.3, spin:-3, knee:.3, gripping:false });
      for (let i = 0; i < 180; i++) {
        advanceLanding(state);
        if (i % 15) continue;
        const pose = landingPose(state);
        rider.draw({ ...base, pose:"down", landingMotion:pose },0,i);
        for (const [side,suffix] of [["l","L"],["r","R"]] as const) {
          for (const [bone,key] of [["Foot","foot"],["Hand","hand"],["Shin","knee"]] as const) {
            const target = pose[`${key}${suffix}`];
            expect(point(bone+"_"+side).distanceTo(new Vector3(target.x,target.y,target.z))).toBeLessThan(.16);
          }
        }
      }
      rider.dispose();
    }
  },
);

it("opens the arms and legs on descent, winds the arms on ascent and brings the feet in at the roof",async()=>{
  const rider=createSubject(await loadGeometry("subject-low"),0);
  const point=(n:string)=>rider.root.getObjectByName(n)!.getWorldPosition(new Vector3());
  const measure=(gap:number,speed:number,tick:number)=>{
    rider.draw({x:0,y:gap+2.45,z:-.42,heightM:1.75,tilt:0,pose:speed>0?"jump":"fall",
      trackingFlight:true,longFlight:true,relativeSpeed:speed,verticalSpeed:speed,launchAge:120},0,tick);
    return {hands:point("Hand_l").distanceTo(point("Hand_r")), feet:point("Foot_l").distanceTo(point("Foot_r")),left:point("Hand_l")};
  };
  const a=measure(30,30,108),b=measure(35,25,133);
  expect(a.left.distanceTo(b.left)).toBeGreaterThan(.20);
  const spread=measure(13,-30,205), justAbove=measure(1.01,-30,205), upright=measure(0,-30,205);
  expect(spread.hands).toBeGreaterThan(1.19);
  expect(spread.feet).toBeGreaterThan(.7);
  expect(justAbove.feet).toBeCloseTo(spread.feet,4);
  expect(upright.feet).toBeLessThan(.38);
  rider.dispose();
});

it.each(["subject", "subject-low"])(
  "plants both shoes and raises the hips after a moderate return on %s",
  async (name) => {
    const { createSimulation, healthyInjury } = await import("../../src/physics/session");
    const sim = createSimulation({ floor: 6, forceN: 14800, injury: healthyInjury(), passengers: [] });
    const rider = createSubject(await loadGeometry(name), 0);
    const height = (joint: string) => rider.root.getObjectByName(joint)!.getWorldPosition(new Vector3()).y;
    let lowestHip = Infinity;
    try {
      while (!sim.closed) {
        if (sim.tick === 203) sim.jump();
        sim.step();
        const f = sim.frame(), player = f.people[0];
        if (player.y !== 0 || player.returnAge > 200) continue;
        rider.draw(player, f.cabinY, f.motionTick);
        lowestHip = Math.min(lowestHip, height("Hips"));
        for (const side of ["l", "r"]) {
          expect(height("Foot_" + side)).toBeLessThan(0.13);
          expect(height("Hand_" + side)).toBeGreaterThan(0.24);
        }
      }
      expect(height("Hips") - lowestHip).toBeGreaterThan(0.28);
      expect(height("Head")).toBeGreaterThan(1.48);
    } finally {
      rider.dispose();
    }
  },
);

it("loops the four home dance phrases and releases the pose for normal play", async () => {
  const actor = createSubject(await loadGeometry("subject-low"), 0);
  const point = (name: string) => actor.root.getObjectByName(name)!.getWorldPosition(new Vector3());
  try {
    const samples = [.24, 4.24, 8.24, 12.24, 16.24].map(time => {
      actor.dance(time);
      return [point("Hand_l"), point("Foot_l")];
    });
    expect(samples[4][0].distanceTo(samples[0][0])).toBeLessThan(.0001);
    expect(samples[4][1].distanceTo(samples[0][1])).toBeLessThan(.0001);
    for (let i = 1; i < 4; i++) {
      expect(samples[i][0].distanceTo(samples[i-1][0]) + samples[i][1].distanceTo(samples[i-1][1])).toBeGreaterThan(.08);
    }
    actor.draw({x:0,y:0,z:-.42,tilt:0,heightM:1.75,pose:"brace"}, 0, 0);
    expect(point("Hand_l").distanceTo(samples[0][0])).toBeGreaterThan(.25);
  } finally { actor.dispose(); }
});

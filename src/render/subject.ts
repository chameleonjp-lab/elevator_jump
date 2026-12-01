import * as T from "three";
import { GEOMETRY } from "../physics/elevator";
import { landingGeometry, type Landing } from "../physics/landing";
import { riderHull } from "./rider-contact";
import { clone } from "three/addons/utils/SkeletonUtils.js";

export interface PersonFrame {
  x: number;
  y: number;
  z: number;
  tilt: number;
  pose: string;
  grippingRail?: boolean;
  railReleaseAge?: number;
  heightM: number;
  knee?: number;
  hip?: number;
  arm?: number;
  alive?: boolean;
  injury?: readonly number[];
  launchAge?: number;
  verticalSpeed?: number;
  trackingFlight?: boolean;
  returnAge?: number;
  longFlight?: boolean;
  relativeSpeed?: number;
  landingMotion?: Pick<Landing, "shin" | "thigh" | "trunk" | "forearm"> | null;
  load?: number;
  impactAge?: number;
  previousPose?: string;
  poseAge?: number;
}
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const pos = (o: T.Object3D) => o.getWorldPosition(vec());
const { clamp, smoothstep, lerp } = T.MathUtils;
const localY = vec(0, 1, 0);
const supported = (pose: string) => !["jump", "fall", "escape"].includes(pose);

function aim(b: T.Bone, direction: T.Vector3) {
  if (direction.lengthSq() < 1e-10) return;
  const old = b.getWorldQuaternion(new T.Quaternion());
  const change = new T.Quaternion().setFromUnitVectors(
    localY.clone().applyQuaternion(old),
    direction.normalize(),
  );
  const parent = b.parent!.getWorldQuaternion(new T.Quaternion());
  b.quaternion.copy(parent.invert().multiply(change.multiply(old)));
  b.updateWorldMatrix(false, false);
}

// Set both segments in the same bend plane. Bounds are art-direction controls
// for healthy flexion. Rotation of the plane is reserved for local injury.
function reach(
  first: T.Bone,
  middle: T.Bone,
  end: T.Bone,
  target: T.Vector3,
  pole: T.Vector3,
  maxFlex: number,
  twist: number,
) {
  const start = pos(first),
    joint = pos(middle),
    tip = pos(end);
  const a = start.distanceTo(joint),
    b = joint.distanceTo(tip);
  const axis = target.clone().sub(start);
  const length = clamp(
    axis.length(),
    Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(maxFlex)),
    a + b - 0.0001,
  );
  axis.normalize();
  const outward = pole.clone().sub(start);
  outward
    .addScaledVector(axis, -outward.dot(axis))
    .normalize()
    .applyAxisAngle(axis, twist);
  const along = (a * a - b * b + length * length) / (2 * length);
  const bend = axis
    .clone()
    .multiplyScalar(along)
    .addScaledVector(outward, Math.sqrt(Math.max(0, a * a - along * along)));
  aim(first, bend);
  aim(middle, start.addScaledVector(axis, length).sub(pos(middle)));
}

export function createSubject(template: T.Object3D, index: number) {
  const root = clone(template),
    bones = new Map<string, T.Bone>();
  const rests = new Map<T.Bone, T.Quaternion>(),
    faces: T.Mesh[] = [];
  const ownMaterials: T.Material[] = [];
  root.traverse((obj) => {
    if (obj instanceof T.Bone) {
      bones.set(obj.name, obj);
      rests.set(obj, obj.quaternion.clone());
    }
    if (obj instanceof T.Mesh) {
      obj.frustumCulled = false;
      if (obj.morphTargetDictionary) faces.push(obj);
      if (
        index &&
        obj.material instanceof T.MeshStandardMaterial &&
        ["Suit wool", "Lapel satin", "Silk necktie"].includes(obj.material.name)
      ) {
        obj.material = obj.material.clone();
        const tie = obj.material.name === "Silk necktie";
        const tint =
          index === 1
            ? tie
              ? "#334d70"
              : "#adb5b3"
            : tie
              ? "#36645e"
              : "#beafa3";
        if (tie) obj.material.color.set(tint);
        else if (obj.material.map) obj.material.color.set(tint);
        else obj.material.color.multiply(new T.Color(tint));
        ownMaterials.push(obj.material);
      }
    }
  });
  const bone = (n: string) => bones.get(n)!;
  const hips = bone("Hips"),
    restHips = hips.position.clone();
  // Shoes are rigidly bound. Store their actual sole outline in foot space so
  // the same floor constraint works when the ankle rolls or a knee gives way.
  root.updateWorldMatrix(true, true);
  const soles: { foot: T.Bone; outline: T.Vector3[]; neutral: T.Quaternion }[] =
    [];
  for (const side of ["l", "r"]) {
    const foot = bone("Foot_" + side),
      points: T.Vector3[] = [];
    root.traverse((obj) => {
      if (
        !(obj instanceof T.SkinnedMesh) ||
        (obj.material as T.Material).name !== "Black outsole"
      )
        return;
      const attr = obj.geometry.getAttribute("position");
      for (let i = 0; i < attr.count; i++) {
        const point = obj.localToWorld(vec().fromBufferAttribute(attr, i));
        if (point.x > 0 === (side === "l"))
          points.push(foot.worldToLocal(point));
      }
    });
    // Convex support points suffice for the tilted sole in any game pose.
    const extreme = new Set<T.Vector3>();
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1])
        for (const z of [-1, 0, 1]) {
          if ((x || y || z) && points.length) {
            const d = vec(x, y, z);
            extreme.add(points.reduce((a, b) => (a.dot(d) > b.dot(d) ? a : b)));
          }
        }
    soles.push({
      foot,
      outline: [...extreme],
      neutral: foot.getWorldQuaternion(new T.Quaternion()),
    });
  }

  function drawLanding(p: PersonFrame, cabinY: number) {
    const angles = p.landingMotion!;
    const g = landingGeometry(angles),
      scale = p.heightM / 1.75;
    const floor = p.y - cabinY;
    root.position.set(p.x, floor, p.z);
    root.scale.setScalar(scale);
    root.rotation.set(0, 0, 0);
    for (const [b, q] of rests) b.quaternion.copy(q);
    hips.position.copy(restHips);
    hips.position.y += g.hipY - 0.902;
    hips.position.z += g.hipZ;
    hips.rotateX(angles.trunk);
    root.updateWorldMatrix(true, true);
    // The thigh attachment is slightly behind the pelvis pivot on this skin.
    // Keep that joint on the solved chain even as the torso rotates forward.
    const attachment = root.worldToLocal(pos(bone("Thigh_l")));
    hips.position.y += g.hipY - attachment.y;
    hips.position.z += g.hipZ - attachment.z;
    root.updateWorldMatrix(true, true);
    const target = (x: number, y: number, z: number) =>
      root.localToWorld(vec(x, y, z));
    for (const [index, side] of ["l", "r"].entries()) {
      const sign = index === 0 ? 1 : -1;
      const b = (n: string) => bone(n + "_" + side);
      aim(b("Thigh"), vec(0, -Math.cos(angles.thigh), Math.sin(angles.thigh)));
      aim(b("Shin"), vec(0, -Math.cos(angles.shin), -Math.sin(angles.shin)));
      const foot = b("Foot");
      foot.quaternion.copy(
        foot
          .parent!.getWorldQuaternion(new T.Quaternion())
          .invert()
          .multiply(soles[index].neutral),
      );
      const shoulder = pos(b("UpperArm"));
      const elbow = target(sign * 0.235, g.elbowY, g.elbowZ);
      const palm = target(sign * 0.26, g.palmY, g.palmZ);
      // Aim the upper arm first; both segments then preserve their skinned lengths.
      aim(b("UpperArm"), elbow.clone().sub(shoulder));
      aim(b("Forearm"), palm.clone().sub(pos(b("Forearm"))));
      aim(b("Hand"), vec(0, -0.08, 1));
    }
    for (const mesh of faces)
      for (const [name, i] of Object.entries(mesh.morphTargetDictionary!))
        mesh.morphTargetInfluences![i] = name === "Pain" ? 0.85 : 0;
  }

  function draw(p: PersonFrame, cabinY: number, tick: number) {
    if (p.landingMotion) {
      drawLanding(p, cabinY);
      return;
    }
    const scale = p.heightM / 1.75,
      floor = p.y - cabinY;
    const far = !!(p.trackingFlight && p.longFlight);
    const gap = floor - GEOMETRY.roof;
    const reentry =
      p.trackingFlight && (p.relativeSpeed ?? 0) < 0
        ? 1 - smoothstep(gap, 0, 1)
        : 0;
    const descent = p.trackingFlight
      ? 1 - smoothstep(p.verticalSpeed ?? 0, -2, 3)
      : 0;
    const spread = descent * (1 - reentry);
    const windmill = far ? (1 - descent) * (1 - reentry) : 0;
    const previous = p.previousPose ?? p.pose;
    const blend = smoothstep(p.poseAge ?? 16, 0, 14);
    const phase = (name: string) =>
      lerp(Number(previous === name), Number(p.pose === name), blend);
    const grounded = supported(p.pose);
    // Once support is measured, plant the soles on that frame. A blended
    // airborne leg target otherwise leaves the shoes lifted after impact.
    const air = grounded ? 0 : lerp(Number(!supported(previous)), 1, blend);
    const gripping = p.grippingRail ?? p.pose === "brace";
    // Once the fingers open, the arms swing away from their last grip in body space.
    const reachBack = gripping
      ? 1
      : 1 - smoothstep(p.railReleaseAge ?? 14, 0, 14);
    const brace = phase("brace"),
      settle = phase("aching") + phase("relief");
    const pain = phase("aching"),
      down = phase("down"),
      fall = phase("fall");
    const breath = p.alive === false ? 0 : Math.sin(tick * 0.031 + index);
    // Distinct balance reactions for each passenger. All phases use recorded time.
    const seconds = tick / 120;
    const live = p.alive === false ? 0 : 1;
    const balance =
      live * Math.sin(seconds * (4.1 + index * 0.32) + index * 2.2);
    const response =
      live * Math.sin(seconds * (6.3 - index * 0.34) + index * 1.7);
    const sway = (1 - settle - down) * balance * (1 - 0.65 * reachBack);
    const tuck = air * (1 - smoothstep(Math.abs(p.verticalSpeed ?? 12), 0, 19));
    const fallingFast = air * smoothstep(-(p.verticalSpeed ?? 0), 1, 23);
    const shock = (p.impactAge ?? 1000) / 120;
    const recoil = Math.exp(-shock * 9) * Math.sin(Math.min(shock, 0.46) * 16);
    const extension = 1 - smoothstep(p.launchAge ?? 1000, 0, 19);
    const knee = clamp(Math.abs(p.knee ?? 0.08), 0, 1.55);
    const injury = (i: number) => p.injury?.[i] ?? 0;
    const limp = (value: number) => smoothstep(value, 4, 65);
    const broken = (value: number) => smoothstep(value, 45, 95);
    const back = limp(Math.max(injury(2) * 0.6, injury(3) * 0.55, injury(5)));
    const legs = [12, 15].map((i) =>
      Math.max(injury(i), injury(i + 1), injury(i + 2)),
    );
    const favor = limp(legs[1]) - limp(legs[0]);
    const age = p.launchAge ?? 1000;
    const lifting = age < 40 && (p.impactAge ?? 1000) > age;
    const push = lifting ? smoothstep(age, 0, 18) : 0;
    const load = smoothstep(p.load ?? 0, 0, 1) * (1 - push);
    const sweep = lifting
      ? smoothstep(age, 0, 23) * (1 - smoothstep(age, 24, 40))
      : 0;
    // The fixed-height rail needs a shallow stance. Include the takeoff dip in
    // that stance so a fully prepared rider does not sink below the handholds.
    const kneeDrop = 0.72 * (1 - Math.cos(knee));
    const freeDrop = (1 - air) * (kneeDrop + 0.055 * brace + 0.22 * recoil)
      + load * 0.34;
    // The player starts higher to leave room for the preload. Passengers just brace.
    const railDrop = (index === 0 ? 0.24 : 0.335) + (p.heightM - 1.75) * 0.65
      + 0.095 * load + 0.45 * kneeDrop;
    const crouch = clamp(
      lerp(freeDrop, railDrop, reachBack) + 0.035 * back + 0.033 * Math.abs(sway),
      0,
      0.54,
    );
    const lean = clamp(
      (p.hip ?? 0) * 0.42 +
        0.16 * Math.max(brace, reachBack) +
        0.32 * recoil +
        0.12 * pain +
        0.24 * back +
        0.018 * breath +
        load * lerp(0.46, 0.16, reachBack) -
        sweep * 0.08,
      -0.42,
      0.7,
    );
    root.position.set(p.x, floor, p.z);
    root.scale.setScalar(scale);
    root.rotation.set(spread * 0.64, 0, p.tilt * (1 - reentry), "ZYX");
    for (const [b, q] of rests) b.quaternion.copy(q);
    hips.position.copy(restHips);
    hips.position.y -= crouch;
    hips.position.z -= load * lerp(0.13, 0.055, reachBack) + 0.04 * reachBack;
    hips.position.x -= 0.065 * p.x * reachBack;
    hips.position.x += favor * 0.042 * (1 - air);
    hips.position.x += sway * (0.025 + 0.016 * air);
    hips.rotateZ(0.048 * favor + sway * 0.053 + 0.045 * p.x * reachBack);
    bone("Spine").rotateZ(-0.078 * sway);
    bone("Ribcage").rotateY(0.061 * response * (1 - down));
    bone("Chest").rotateX(tuck * 0.19 - fallingFast * 0.11);
    bone("Spine").rotateX(lean * 0.43);
    bone("Ribcage").rotateX(lean * 0.34);
    bone("Chest").rotateX(lean * 0.23);
    bone("Chest").rotateY(
      0.055 * (brace + air * breath) +
        0.13 * recoil * (index % 2 === 0 ? 1 : -1),
    );
    bone("Neck").rotateX(
      -lean * 0.45 + 0.065 * settle + 0.11 * recoil + limp(injury(1)) * 0.1,
    );
    bone("Head").rotateX(
      0.045 * fall + 0.12 * down + 0.13 * fallingFast - 0.1 * tuck,
    );
    bone("Head").rotateY(
      (p.alive === false ? 0 : Math.sin(tick * 0.009 + index)) * 0.058 +
        0.085 * brace,
    );
    root.updateWorldMatrix(true, true);
    const world = (x: number, y: number, z: number) =>
      root.localToWorld(vec(x, y, z));
    for (const [side, s] of [
      ["l", 1],
      ["r", -1],
    ] as const) {
      const b = (n: string) => bone(n + "_" + side);
      const armIndex = s === 1 ? 6 : 9,
        legIndex = s === 1 ? 12 : 15;
      const leg = legs[s === 1 ? 0 : 1],
        shin = Math.max(injury(legIndex) * 0.7, injury(legIndex + 1));
      const elbow = Math.max(injury(armIndex) * 0.7, injury(armIndex + 1));
      const wristHurt = injury(armIndex + 2),
        ankleHurt = injury(legIndex + 2);
      const up = clamp(p.arm ?? 0.16, 0, 1.8);
      const stride = Math.sin(index * 2.1 + 0.7) * s;
      const cycle =
        live * Math.sin(seconds * (4.6 + index * 0.22) + index + s * 1.35);
      const freeLeg = air * (1 - extension) * (1 - 0.6 * limp(leg));
      const ankleX = s * (0.19 + 0.018 * limp(leg));
      const ankle = world(
        ankleX,
        0.075 -
          0.00476 * (1 - air) +
          air *
            (0.045 + 0.23 * knee + 0.095 * fall + 0.045 * stride) *
            (1 - extension) +
          0.016 * limp(leg) +
          0.035 * sweep +
          freeLeg * (0.13 * tuck + 0.062 * (1 + cycle)),
        0.016 +
          air * (0.065 * stride - 0.12 * fall) +
          freeLeg * (0.13 * cycle + 0.11 * tuck) +
          0.034 * limp(leg),
      );
      const beat = seconds * 10.6 + index + (s === 1 ? 0 : Math.PI);
      ankle.lerp(
        world(
          s * 0.23,
          0.19 + 0.15 * Math.sin(beat),
          0.06 + 0.24 * Math.cos(beat),
        ),
        windmill,
      );
      ankle.lerp(world(s * 0.47, 0.13, 0.025), spread);
      ankle.lerp(world(s * 0.15, 0.07, 0), reentry);
      reach(
        b("Thigh"),
        b("Shin"),
        b("Foot"),
        ankle,
        world(0.2 * s, 0.49, 0.77),
        2.38,
        s * 2.9 * broken(shin),
      );
      const footDirection = world(0, -0.05 - air * 0.07, 0.202).sub(
        world(0, 0, 0),
      );
      aim(b("Foot"), footDirection);
      if (grounded || reentry > 0) {
        const foot = b("Foot"),
          neutral = soles[s === 1 ? 0 : 1].neutral;
        const planted = foot
          .parent!.getWorldQuaternion(new T.Quaternion())
          .invert()
          .multiply(neutral);
        foot.quaternion.slerp(
          planted,
          grounded ? 1 - smoothstep(Math.abs(p.tilt), 0.28, 1.12) : reentry,
        );
      }
      b("Foot").rotateY(s * (0.1 * limp(ankleHurt) + 0.62 * broken(ankleHurt)));
      b("Foot").rotateX(0.42 * broken(ankleHurt) + sweep * 0.38);

      const gripWidth = index === 0 ? 0.34 : 0.285;
      const railX = clamp(p.x + s * gripWidth, -1.015, 1.015);
      const railY = GEOMETRY.railHeight + (gripping ? 0 : floor);
      const railZ = GEOMETRY.railZ;
      const shoulder = b("Clavicle");
      shoulder.rotateX(
        0.08 * air + 0.055 * recoil + 0.075 * cycle * (1 - reachBack),
      );
      shoulder.rotateZ(
        s * (0.07 * up + 0.09 * reachBack - 0.085 * limp(elbow)),
      );
      const swing =
        (air *
          (0.15 + up * 0.13 + 0.19 * fall + 0.055 * stride) *
          (1 - 0.7 * extension) +
          recoil * 0.08) *
        (1 - 0.65 * limp(elbow));
      const wrist = world(
        s *
          (0.251 +
            0.035 * up +
            0.045 * air +
            0.12 * fallingFast +
            0.042 * cycle * air),
        0.925 -
          crouch +
          0.064 * up +
          swing -
          0.045 * limp(elbow) +
          0.55 * sweep +
          air * (0.15 * cycle + 0.2 * fallingFast) +
          0.04 * sway * s,
        0.07 +
          0.095 * up +
          0.17 * air -
          0.18 * extension * air +
          0.06 * limp(elbow) -
          0.25 * load +
          0.24 * sweep +
          cycle * (0.036 + 0.11 * air),
      );
      if (side === "r")
        wrist.lerp(
          world(-0.084, 1.12 - crouch + 0.018 * breath, 0.192 + 0.024 * back),
          settle,
        );
      wrist.lerp(
        world(
          s * (0.35 + 0.25 * Math.cos(beat)),
          1.36 + 0.42 * Math.sin(beat),
          0.22 * Math.cos(beat),
        ),
        windmill,
      );
      wrist.lerp(world(s * 0.82, 1.61, 0.075), spread);
      wrist.lerp(world(s * 0.27, 1.08, 0.22), reentry);
      wrist.lerp(
        vec(
          railX - s * 0.03 * scale,
          railY - 0.018 * scale,
          railZ + 0.109 * scale,
        ),
        reachBack,
      );
      if (grounded) wrist.y = Math.max(wrist.y, floor + 0.145 * scale);
      reach(
        b("UpperArm"),
        b("Forearm"),
        b("Hand"),
        wrist,
        world(s * (0.32 + 0.12 * air), 1.1 - crouch, -0.35).lerp(
          world(s * 0.16, 0.58 - crouch, -0.33),
          reachBack,
        ),
        2.52,
        -s * 2.78 * broken(elbow) * (1 - reachBack),
      );
      const hand = b("Hand");
      const fingerDirection = world(s * 0.012, -0.18, 0.065 + 0.055 * air).sub(
        world(0, 0, 0),
      );
      const wristFollow = Math.max(sweep, spread, windmill * 0.72);
      if (wristFollow > 0) {
        const forward = pos(hand)
          .sub(pos(b("Forearm")))
          .normalize();
        fingerDirection.lerp(
          forward.multiplyScalar(fingerDirection.length()),
          wristFollow,
        );
      }
      if (side === "r")
        fingerDirection.lerp(
          world(0.095, -0.012, 0.012).sub(world(0, 0, 0)),
          settle,
        );
      fingerDirection.lerp(
        vec(railX, railY + 0.044, railZ).sub(pos(hand)),
        reachBack,
      );
      aim(hand, fingerDirection);
      if (gripping) {
        // Put the row of knuckles along the rail before curling the fingers.
        // The wrist aim alone leaves the index knuckle buried in the cylinder.
        const axis = localY
          .clone()
          .applyQuaternion(hand.getWorldQuaternion(new T.Quaternion()));
        const knuckles = pos(b("Finger5_1")).sub(pos(b("Finger2_1")));
        knuckles.addScaledVector(axis, -axis.dot(knuckles)).normalize();
        const across = vec(Math.sign(knuckles.x) || 1, 0, 0);
        across.addScaledVector(axis, -axis.dot(across)).normalize();
        const roll = Math.atan2(
          axis.dot(knuckles.clone().cross(across)),
          knuckles.dot(across),
        );
        hand.rotateY(roll);
      }
      if (!gripping) hand.rotateZ(s * 0.62 * broken(wristHurt));
      for (let f = 1; f <= 5; f++) {
        const fx = pos(b("Finger" + f + "_1")).x;
        for (let ph = 1; ph <= 3; ph++) {
          const joint = b("Finger" + f + "_" + ph);
          joint.rotateX(f === 1 ? 0 : -0.14 - 0.08 * pain + 0.07 * air);
          if (gripping) {
            const angle = f === 1 ? 1.06 + ph * 0.32 : ph * 0.68;
            aim(
              joint,
              vec(
                fx,
                railY + 0.04 * Math.cos(angle),
                railZ + (f === 1 ? 0.04 : -0.039) * Math.sin(angle),
              ).sub(pos(joint)),
            );
          }
        }
      }
    }
    if (grounded) {
      let low = Infinity;
      for (const { foot, outline } of soles) {
        foot.updateWorldMatrix(true, false);
        const m = foot.matrixWorld.elements;
        for (const v of outline)
          low = Math.min(low, m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13]);
      }
      if (low < floor) root.position.y += floor - low;
    }
    const expression =
      p.pose === "down" || p.pose === "impact" || p.pose === "aching"
        ? "Pain"
        : p.pose === "fall" || p.pose === "brace"
          ? "Fear"
          : p.pose === "jump" || p.pose === "crouch"
            ? "Effort"
            : "Relief";
    for (const mesh of faces)
      for (const [key, i] of Object.entries(mesh.morphTargetDictionary!))
        mesh.morphTargetInfluences![i] =
          key === "Blink" && p.alive !== false
            ? Math.max(0, 1 - Math.abs(((tick + index * 79) % 337) - 14) / 7)
            : key === expression
              ? expression === "Relief"
                ? 0.45
                : p.pose === "aching"
                  ? 0.48
                  : 0.85
              : 0;
  }
  return {
    root,
    draw,
    hull: riderHull(root, bone),
    dispose() {
      for (const m of ownMaterials) m.dispose();
      root.traverse((o) => {
        if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
      });
    },
  };
}

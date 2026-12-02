import * as T from "three";
import { GEOMETRY } from "../physics/elevator";
import type { Joint, LandingPose } from "../physics/landing";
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
  landingMotion?: LandingPose | null;
  load?: number;
  impactAge?: number;
  previousPose?: string;
  poseAge?: number;
}
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const pos = (o: T.Object3D) => o.getWorldPosition(vec());
const { clamp, smoothstep, lerp } = T.MathUtils;
const localY = vec(0, 1, 0);
const sides = [["l", 1], ["r", -1]] as const;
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
  alignHinge = 0,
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
  const forearm = start.addScaledVector(axis, length).sub(pos(middle));
  if (alignHinge > 0) {
    // Rotate the upper arm in its socket so flexion occurs around the elbow's
    // original hinge, instead of bending the forearm sideways to reach the bar.
    const restDirection = pos(end).sub(pos(middle)).projectOnPlane(bend);
    const flexDirection = forearm.clone().projectOnPlane(bend);
    const roll = Math.atan2(bend.dot(restDirection.clone().cross(flexDirection)),
      restDirection.dot(flexDirection));
    first.rotateY(roll * alignHinge);
  }
  aim(middle, forearm);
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
  root.updateWorldMatrix(true, true);
  const armLengths = sides.map(([side]) => {
    const shoulder = pos(bone("UpperArm_" + side));
    const elbow = pos(bone("Forearm_" + side));
    return shoulder.distanceTo(elbow) + elbow.distanceTo(pos(bone("Hand_" + side)));
  });
  // Carry the shoulder girdle with a raised arm before solving the elbow and
  // wrist. Work in the posed chest frame so leaning or falling cannot turn a
  // sideways reach into a shrug.
  const chest = bone("Chest");
  const chestUp = vec(0, 1, 0).applyQuaternion(chest.getWorldQuaternion(new T.Quaternion()).invert());
  function liftShoulder(side: "l" | "r", target: T.Vector3) {
    const socket = pos(bone("UpperArm_" + side));
    const up = chestUp.clone().applyQuaternion(chest.getWorldQuaternion(new T.Quaternion()));
    const height = target.clone().sub(socket).dot(up) / root.scale.y;
    const lift = .55 * smoothstep(height, -.04, .45);
    if (lift === 0) return;
    const clavicle = bone("Clavicle_" + side);
    const direction = socket.sub(pos(clavicle)).normalize();
    const axis = direction.clone().cross(up).normalize();
    aim(clavicle, direction.applyAxisAngle(axis, lift));
  }
  function shapeSleeveCap(side: "l" | "r") {
    const cap = bones.get("SleeveCap_" + side);
    if (!cap) return;
    const upper = bone("UpperArm_" + side);
    const rest = rests.get(cap)!;
    const from = localY.clone().applyQuaternion(rest);
    const to = localY.clone().applyQuaternion(upper.quaternion);
    const swing = new T.Quaternion().setFromUnitVectors(from, to);
    cap.quaternion.identity().slerp(swing, .5).multiply(rest);
    const clavicle = cap.parent!;
    const up = chestUp.clone().applyQuaternion(chest.getWorldQuaternion(new T.Quaternion()))
      .applyQuaternion(clavicle.getWorldQuaternion(new T.Quaternion()).invert());
    const elevation = smoothstep(to.dot(up), .02, .78);
    // Match the upper arm's socket, then gather the top of the sleeve towards
    // the neck as the elbow rises. Both bones share their rest frame.
    cap.position.copy(upper.position).addScaledVector(up, .019 * elevation)
      .addScaledVector(localY, -.014 * elevation);
  }

  // Shoes are rigidly bound. Store their actual sole outline in foot space so
  // the same floor constraint works when the ankle rolls or a knee gives way.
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

  function soleHeight() {
    let low = Infinity;
    for (const { foot, outline } of soles) {
      foot.updateWorldMatrix(true, false);
      const m = foot.matrixWorld.elements;
      for (const v of outline)
        low = Math.min(low, m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13]);
    }
    return low;
  }

  function drawLanding(p: PersonFrame) {
    const pose = p.landingMotion!;
    const point = (name: Joint) => vec(pose[name].x, pose[name].y, pose[name].z);
    const pelvis = point("hipL").lerp(point("hipR"), .5);
    const upper = point("shoulderL").lerp(point("shoulderR"), .5);
    const across = point("hipL").sub(point("hipR")).normalize();
    const forward = across.clone().cross(upper.sub(pelvis)).normalize();
    const upright = forward.clone().cross(across);
    root.scale.setScalar(p.heightM / 1.75);
    root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(across, upright, forward));
    root.rotateX(-Math.atan2(.027, .456)); // Shoulder offset in the suit's bind pose.
    root.position.copy(pelvis);
    for (const [b, q] of rests) b.quaternion.copy(q);
    hips.position.copy(restHips);
    root.updateWorldMatrix(true, true);
    const centre = pos(bone("Thigh_l")).lerp(pos(bone("Thigh_r")), .5);
    root.position.add(pelvis.clone().sub(centre));
    root.updateWorldMatrix(true, true);
    aim(bone("Neck"), point("head").sub(pos(bone("Neck"))));
    for (const [side, suffix] of [["l","L"], ["r","R"]] as const) {
      const steer = (part: string, end: Joint) => {
        const joint = bone(part + "_" + side);
        aim(joint, point(end).sub(pos(joint)));
      };
      steer("Thigh", `knee${suffix}`); steer("Shin", `foot${suffix}`); steer("Foot", `toe${suffix}`);
      steer("UpperArm", `elbow${suffix}`); steer("Forearm", `hand${suffix}`);
      shapeSleeveCap(side);
      aim(bone("Hand_" + side), point(`hand${suffix}`).sub(point(`elbow${suffix}`)));
    }
    for (const mesh of faces)
      for (const [name, i] of Object.entries(mesh.morphTargetDictionary!))
        mesh.morphTargetInfluences![i] = name === "Pain" ? 0.85 : 0;
  }

  // Running man, crossover shuffle, side kicks and disco points from Odoleon's
  // choreography, retargeted to the suit using floor and hand targets.
  function dance(seconds: number) {
    const beat = seconds * 2;
    const step = Math.sin(Math.PI * beat);
    const pulse = Math.sin(Math.PI * beat) ** 2;
    const phrase = Math.floor(beat / 8) % 4;
    const blend = smoothstep(beat % 8, 7, 8);
    const weight = (i: number) =>
      (i === phrase ? 1 - blend : 0) + (i === (phrase + 1) % 4 ? blend : 0);
    const run = weight(0), shuffle = weight(1), kick = weight(2), point = weight(3);
    const shift = step * (.09 + .16 * shuffle);
    const turn = step * (.12 + .22 * point);
    root.position.set(shift, 0, -.20);
    root.scale.setScalar(1);
    root.rotation.set(0, turn, 0);
    for (const [b, q] of rests) b.quaternion.copy(q);
    hips.position.copy(restHips);
    hips.position.y -= .075 + .085 * (1 - pulse);
    hips.rotateZ(step * (.07 + .09 * kick));
    bone("Ribcage").rotateY(-turn * .8);
    bone("Spine").rotateX(.10 * run);
    bone("Head").rotateZ(-step * .08);
    root.updateWorldMatrix(true, true);
    for (const [side, sign] of sides) {
      const up = Math.max(0, sign * step);
      const arm = Math.max(0, -sign * step);
      const joint = (name: string) => bone(name + "_" + side);
      const ankle = vec(sign * (.155 + up * (.40 * kick - .20 * shuffle)),
        .10 + up * (.13 + .20 * run + .16 * kick), -.19 + sign * step * (.19 * run + .09 * shuffle));
      reach(joint("Thigh"), joint("Shin"), joint("Foot"), ankle,
        vec(shift + sign * .20, .44, .48), 2.38, 0);
      const sole = soles[side === "l" ? 0 : 1];
      sole.foot.quaternion.copy(sole.foot.parent!.getWorldQuaternion(new T.Quaternion()).invert().multiply(sole.neutral));
      const wrist = vec(shift + sign * (.28 + .16 * shuffle + arm * (.28 * point + .16 * kick)),
        1.02 + .14 * pulse + arm * (.41 * run + .73 * point + .32 * kick),
        .12 + arm * (.23 * run + .13 * shuffle));
      liftShoulder(side, wrist);
      reach(joint("UpperArm"), joint("Forearm"), joint("Hand"), wrist,
        vec(shift + sign * .58, 1.04, -.45), 2.42, 0);
      shapeSleeveCap(side);
      aim(joint("Hand"), pos(joint("Hand")).sub(pos(joint("Forearm"))));
    }
    const support = soleHeight();
    if (Number.isFinite(support)) root.position.y -= support;
    for (const mesh of faces)
      for (const [key, i] of Object.entries(mesh.morphTargetDictionary!))
        mesh.morphTargetInfluences![i] = key === "Relief" ? .40 : 0;
  }

  function draw(p: PersonFrame, cabinY: number, tick: number, riderCount = 1) {
    if (p.landingMotion) {
      drawLanding(p);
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
    const sway = (1 - settle - down) * balance * (1 - 0.90 * reachBack);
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
    // Shared handholds leave less lateral space, so crouch and reach diagonally back.
    const sharedRail = riderCount > 1;
    const railDrop = (sharedRail ? 0.335 : 0.19) + (p.heightM - 1.75) * 0.7
      + 0.065 * load + 0.24 * kneeDrop;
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
    // Leave space behind the shoulders for the reach when riders share the bar.
    root.position.set(p.x, floor, p.z + (sharedRail ? 0.13 : 0) * reachBack);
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
    bone("Ribcage").rotateY(0.061 * response * (1 - down) * (1 - 0.85 * reachBack));
    bone("Chest").rotateX(tuck * 0.19 - fallingFast * 0.11);
    bone("Spine").rotateX(lean * 0.43);
    bone("Ribcage").rotateX(lean * 0.34);
    bone("Chest").rotateX(lean * 0.23);
    bone("Chest").rotateY(
      0.055 * (brace * (1 - reachBack) + air * breath) +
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
    const gripWidth = sharedRail ? (index === 0 ? 0.388 : 0.270) : 0.638 * scale;
    const railX = (sign: number) => clamp(p.x + sign * gripWidth, -1.017, 1.017);
    const railY = GEOMETRY.railHeight + (gripping ? 0 : floor);
    const railZ = GEOMETRY.railZ;
    const gripWrist = (sign: number) => vec(
      railX(sign) - sign * (sharedRail ? 0.027 : 0.076) * scale,
      railY + (sharedRail ? -0.023 : 0.012) * scale,
      railZ + (sharedRail ? 0.1 : 0.096) * scale,
    );
    const up = clamp(p.arm ?? 0.16, 0, 1.8);
    const armCycle = (sign: number) =>
      live * Math.sin(seconds * (4.6 + index * 0.22) + index + sign * 1.35);
    const elbowInjury = (armIndex: number) => Math.max(injury(armIndex) * 0.7, injury(armIndex + 1));
    let depthShift = Infinity;
    for (const [i, [side, sign]] of sides.entries()) {
      const clavicle = bone("Clavicle_" + side);
      const elbow = elbowInjury(sign === 1 ? 6 : 9);
      clavicle.rotateX(0.08 * air + 0.055 * recoil + 0.075 * armCycle(sign) * (1 - reachBack));
      clavicle.rotateZ(sign * (0.07 * up + 0.09 * reachBack - 0.085 * limp(elbow)));
      if (reachBack > 0) {
        // Allow a little bend in each arm. The shorter available reach determines
        // how far the pelvis can move forward while the feet and fingers stay put.
        const reachLength = armLengths[i] * scale * (sharedRail ? 0.947 : 0.988);
        const delta = pos(bone("UpperArm_" + side)).sub(gripWrist(sign));
        const depth = Math.sqrt(Math.max(0, reachLength ** 2 - delta.x ** 2 - delta.y ** 2));
        depthShift = Math.min(depthShift, depth - delta.z);
      }
    }
    if (reachBack > 0) hips.position.z += clamp(depthShift / scale, -0.16, 0.16) * reachBack;
    root.updateWorldMatrix(true, true);
    const world = (x: number, y: number, z: number) =>
      root.localToWorld(vec(x, y, z));
    for (const [side, s] of sides) {
      const b = (n: string) => bone(n + "_" + side);
      const armIndex = s === 1 ? 6 : 9,
        legIndex = s === 1 ? 12 : 15;
      const leg = legs[s === 1 ? 0 : 1],
        shin = Math.max(injury(legIndex) * 0.7, injury(legIndex + 1));
      const elbow = elbowInjury(armIndex);
      const wristHurt = injury(armIndex + 2),
        ankleHurt = injury(legIndex + 2);
      const stride = Math.sin(index * 2.1 + 0.7) * s;
      const cycle = armCycle(s);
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
      wrist.lerp(gripWrist(s), reachBack);
      if (grounded) wrist.y = Math.max(wrist.y, floor + 0.145 * scale);
      liftShoulder(side, wrist);
      reach(
        b("UpperArm"),
        b("Forearm"),
        b("Hand"),
        wrist,
        world(s * (0.32 + 0.12 * air), 1.1 - crouch, -0.35).lerp(
          world(s * 0.20, 0.60 - crouch, -0.34),
          reachBack,
        ),
        2.52,
        -s * 2.78 * broken(elbow) * (1 - reachBack),
        reachBack,
      );
      shapeSleeveCap(side);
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
        vec(railX(s), railY + 0.044, railZ).sub(pos(hand)),
        reachBack,
      );
      aim(hand, fingerDirection);
      if (reachBack > 0) {
        // Put the row of knuckles along the rail before curling the fingers.
        // The wrist aim alone leaves the index knuckle buried in the cylinder.
        const axis = localY
          .clone()
          .applyQuaternion(hand.getWorldQuaternion(new T.Quaternion()));
        const knuckles = pos(b("Finger5_1")).sub(pos(b("Finger2_1")));
        knuckles.addScaledVector(axis, -axis.dot(knuckles)).normalize();
        const across = vec(-s, 0, 0);
        across.addScaledVector(axis, -axis.dot(across)).normalize();
        const roll = Math.atan2(
          axis.dot(knuckles.clone().cross(across)),
          knuckles.dot(across),
        );
        hand.rotateY(roll * reachBack);

        // Turning the palm onto a bar rotates the forearm about its long axis.
        // Transfer that twist out of the wrist, preserving the hand in world space.
        const relative = hand.quaternion.clone().multiply(rests.get(hand)!.clone().invert());
        const twist = 2 * Math.atan2(relative.w < 0 ? -relative.y : relative.y, Math.abs(relative.w));
        const pronation = new T.Quaternion().setFromAxisAngle(
          localY, clamp(twist, -1.40, 1.40) * reachBack,
        );
        b("Forearm").quaternion.multiply(pronation);
        hand.quaternion.premultiply(pronation.invert());
      }
      if (!gripping) hand.rotateZ(s * 0.62 * broken(wristHurt) * (1 - reachBack));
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
    if (grounded) root.position.y += Math.max(0, floor - soleHeight());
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
    dance,
    head: bone("Head"),
    hull: riderHull(root, bone),
    dispose() {
      for (const m of ownMaterials) m.dispose();
      root.traverse((o) => {
        if (o instanceof T.SkinnedMesh) o.skeleton.dispose();
      });
    },
  };
}

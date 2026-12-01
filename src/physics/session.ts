import {
  startLanding,
  advanceLanding,
  landingPose,
  maxLandingTicks,
  type LandingBody,
  recoveryKnee,
  standUpTicks,
} from "./landing";
import {
  makeHuman,
  holdPose,
  massShares,
  crownHeight,
  confineBody,
  type Human,
} from "./human";
import { GEOMETRY, cabinAt } from "./elevator";
import type { HardOccupants } from "../game/types";
import { DT, G, LIMIT, stopTick, height, fallGravity, occupantCount } from "./clock";
import {
  damage,
  compressionDamage,
  totalSeverity,
  effectiveRatio,
  healthyInjury,
  isAlive,
  type Cause,
} from "./contacts";
import { getReference } from "./calibration";
import { impulse, distributeImpulse } from "./jump";
import type { Passenger } from "./passengers";
import { separateRiders } from "./body-contact";
import { roofContact, roofRelativeSpeed } from "./ceiling";
import { bodyAtRest, quietTicks } from "./settlement";
export { getReference, healthyInjury, effectiveRatio };
export { physicsVersion } from "./calibration";
export { severity, totalSeverity } from "./contacts";
export { generatePassengers, type Passenger } from "./passengers";
export interface AttemptInput {
  hardOccupants?: HardOccupants;
  preparationTicks?: number;
  motionOffset?: number;
  floor: number;
  forceN: number;
  injury: number[];
  passengers: Passenger[];
}
interface OutcomeData {
  injuryAfter: number[];
  newDamage: number;
  timingErrorTicks: number | null;
  cause: Cause;
  endTick: number;
  jumpTick: number | null;
  landingImpulse: number;
  ceilingBroken: boolean;
  escapedRoof: boolean;
}
export type Outcome = OutcomeData &
  (
    | {
        kind: "settled";
        alive: boolean;
      }
    | {
        kind: "technical_abort";
        alive: null;
        reason: string;
      }
  );
type Reference = {
  tick: number;
};
export function createSimulation(
  input: AttemptInput,
  measuredReference?: Reference,
) {
  const { floor, forceN } = input;
  const occupants = occupantCount(input);
  const gravity = fallGravity(occupants),
    passengerDamageScale = input.hardOccupants ? 0.25 : 1,
    end = stopTick(floor, occupants),
    start = height(floor),
    stopSeconds = Math.sqrt((2 * start) / gravity);
  const people = [
    makeHuman(
      {
        id: "player",
        heightM: 1.75,
        massKg: 70,
        slotId: 0,
        jumpTick: null,
        forceN,
      },
      start,
      input.injury,
    ),
    ...input.passengers.map((p) =>
      makeHuman(p, start, p.injury ?? healthyInjury()),
    ),
  ];
  for (const h of people) holdPose(h, floor);
  const panels = Array.from({ length: 3 }, (_, i) => ({
    x: (i - 1) * 0.8,
    y: start + GEOMETRY.roof,
    z: 0,
    tilt: 0,
    vy: 0,
    broken: false,
    supported: false,
    spin: 0,
  }));
  let tick = 0,
    cabinY = start,
    quiet = 0,
    firstLanding: number | null = null,
    closed = false,
    jumpTick: number | null = null,
    outcome: Outcome | null = null;
  const events: string[] = [];
  const pendingEvents: string[] = [];
  const player = people[0];
  const inputValid =
    Number.isInteger(floor) &&
    floor >= 2 &&
    floor <= 300 &&
    Number.isFinite(forceN) &&
    forceN >= 0 &&
    forceN <= 200000 &&
    input.injury.length === 18 &&
    input.injury.every((v) => Number.isFinite(v) && v >= 0 && v <= 100) &&
    input.passengers.length <= 2 &&
    input.passengers.every(
      (p) =>
        Number.isFinite(p.heightM + p.massKg + p.forceN) &&
        (!p.injury ||
          (p.injury.length === 18 &&
            p.injury.every((v) => Number.isFinite(v) && v >= 0 && v <= 100))) &&
        p.heightM > 0 &&
        p.massKg > 0 &&
        (p.slotId === 1 || p.slotId === 2) &&
        (p.jumpTick === null ||
          (Number.isInteger(p.jumpTick) && p.jumpTick >= 0)),
    );
  function strike(h: Human, speed: number, cause: Cause, allowance: number) {
    if (speed > 0.9) {
      h.lastImpact = tick;
      // Hard riders absorb side contacts without turning every squeeze into another spin.
      if (!(input.hardOccupants && cause === "passenger"))
        h.spin += Math.min(5, speed * 0.12) * (h.slotId === 1 ? -1 : 1);
      h.kneeSpeed += Math.min(10, speed * 0.28);
      events.push(cause);
    }
    if (!h.alive) return;
    const before = h === player ? totalSeverity(h.injury) : 0;
    const added = damage(
      h.injury,
      speed - allowance,
      cause,
      h.attached && floor >= 30,
      cause === "passenger" ? passengerDamageScale : 1,
    );
    if (h === player && added > 0 && totalSeverity(h.injury) > before)
      events.push("injury");
    h.raw += added;
    if (added > h.largest) {
      h.cause = cause;
      h.largest = added;
    }
    h.alive = isAlive(h.injury);
  }
  function releaseBody(h: Human, speed: number, surface: number) {
    if (h.landingMotion) return;
    h.landingMotion = startLanding({
      x: h.x, y: Math.max(0, surface - cabinY), z: h.z,
      height: h.heightM, speed, vx: h.vx, spin: h.spin, tilt: h.tilt, knee: h.knee,
      gripping: h.launchTick < 0 && tick === end,
    });
  }
  function touchDown(h: Human, speed: number, surface: number) {
    h.hit = true;
    h.contactSpeed = speed;
    if (h === player && tick >= end) firstLanding ??= tick;
    const recover = h.alive && totalSeverity(h.injury) <= 2;
    h.footContactTick = recover ? tick : null;
    if (!recover && (!h.alive || h.trackingFlight)) releaseBody(h, speed, surface);
    if (h.trackingFlight) h.returnTick = tick;
    h.trackingFlight = false;
  }
  function launch(h: Human) {
    if (
      closed ||
      tick >= end ||
      h.spent ||
      !h.alive ||
      !Number.isFinite(h.forceN)
    )
      return "closed" as const;
    h.spent = true;
    if (!h.supported || Math.abs(h.y - cabinY) > 0.04)
      return "no_contact" as const;
    const j = impulse(h.forceN, effectiveRatio(h.injury));
    if (j <= 0) return "no_contact" as const;
    h.attached = false;
    h.supportId = null;
    // The rigid translation is the sum of the segment impulses, not a separate push per limb.
    const distributed = distributeImpulse(j, massShares);
    h.vy += distributed.reduce((sum, segment) => sum + segment, 0) / h.massKg;
    h.supported = false;
    h.launchTick = tick;
    h.kneeSpeed = -1.8;
    if (h.slotId && !input.hardOccupants)
      h.vx = -Math.sign(h.x) * Math.min(1.3, (j / h.massKg) * 0.024);
    if (h === player) pendingEvents.push("jump");
    else events.push("riderJump");
    if (h === player) jumpTick = tick;
    return "accepted" as const;
  }
  function frame() {
    return {
      tick,
      cabinY,
      jumpTick,
      motionTick: (input.motionOffset ?? 0) + tick,
      stopTick: end,
      floor: Math.min(floor, 1 + Math.ceil(cabinY / 3)),
      events: [...events],
      people: people.map((h) => ({
        id: h.id,
        x: h.x,
        y: h.y,
        z: h.z,
        tilt: h.tilt,
        verticalSpeed: h.vy,
        outside:
          h.y + h.heightM * 0.5 > cabinY + GEOMETRY.roof &&
          (h.trackingFlight || h.above),
        trackingFlight: h.trackingFlight,
        longFlight: h.longFlight,
        relativeSpeed: h.vy - (tick >= end ? 0 : -gravity * tick * DT),
        landingMotion: h.landingMotion ? landingPose(h.landingMotion) : null,
        returnAge: tick - h.returnTick,
        pose: h.pose,
        grippingRail: h.attached && h.alive,
        railReleaseAge: h.attached
          ? undefined
          : tick - (h.launchTick >= 0 ? h.launchTick : end),
        // Keep the visual preload on the recorded frame, including an immediate launch.
        load:
          h === player &&
          (h.attached ||
            (h.launchTick >= 0 &&
              tick - h.launchTick < 20 &&
              h.lastImpact < h.launchTick))
            ? Math.min(
                1,
                ((input.preparationTicks ?? 60) +
                  (h.launchTick >= 0 ? h.launchTick : tick)) /
                  60,
              )
            : 0,
        heightM: h.heightM,
        knee: h.knee,
        hip: h.hip,
        arm: h.arm,
        alive: h.alive,
        injury: [...h.injury],
        launchAge: tick - h.launchTick,
        impactAge: tick - h.lastImpact,
        previousPose: h.previousPose,
        poseAge: tick - h.poseTick,
      })),
      panels: panels.map(({ x, y, z, tilt, broken }) => ({
        x,
        y,
        z,
        tilt,
        broken,
      })),
    };
  }
  function hasLanded(h: Human) {
    if (h.landingMotion) return h.supported && !h.landingMotion.moving;
    return (
      bodyAtRest(h) &&
      !h.trackingFlight &&
      (h.footContactTick === null ||
        tick - h.footContactTick >= standUpTicks)
    );
  }
  function finish(kind: Outcome["kind"]) {
    closed = true;
    const reference =
      kind === "settled" && jumpTick !== null
        ? (measuredReference ??
          getReference(floor, input.injury, occupants))
        : null;
    const terminal =
      kind === "settled"
        ? { kind: "settled" as const, alive: player.alive }
        : {
            kind: "technical_abort" as const,
            alive: null,
            reason: "invalid_or_timeout",
          };
    outcome = {
      ...terminal,
      injuryAfter: [...player.injury],
      newDamage: player.raw,
      timingErrorTicks:
        reference && jumpTick !== null ? jumpTick - reference.tick : null,
      cause: player.cause,
      endTick: tick,
      jumpTick,
      landingImpulse: player.landing,
      escapedRoof: player.escaped,
      ceilingBroken: panels.some((p) => p.broken),
    };
    return outcome;
  }
  function step() {
    if (closed) return null;
    if (!inputValid) return finish("technical_abort");
    const damageAtStart = player.raw;
    events.splice(0, events.length, ...pendingEvents.splice(0));
    for (const h of people.slice(1)) if (h.jumpTick === tick) launch(h);
    const cabinStartV = tick >= end ? 0 : -gravity * tick * DT;
    const movingSeconds = Math.max(0, Math.min(DT, stopSeconds - tick * DT));
    // Everyone shares the cabin acceleration during the drop and ordinary gravity after impact.
    // Only the fraction before contact contributes the extra acceleration on the final tick.
    const extra = gravity - G;
    const velocityDrop = G * DT + extra * movingSeconds;
    const fallDistance =
      (G * DT * DT) / 2 + extra * movingSeconds * (DT - movingSeconds / 2);
    const priorFloor = Math.ceil(cabinY / 3);
    ++tick;
    cabinY = cabinAt(floor, tick, gravity);
    const cabinV = tick >= end ? 0 : -gravity * tick * DT;
    if (tick === end) events.push("brake");
    else if (Math.ceil(cabinY / 3) < priorFloor)
      events.push(priorFloor === 2 ? "approach" : "pass");
    const oldPanelY = panels.map((p) => p.y);
    for (const p of panels) {
      if (!p.broken) {
        p.y = cabinY + GEOMETRY.roof;
        p.vy = cabinV;
        continue;
      }
      if (!p.supported) {
        p.y += p.vy * DT - fallDistance;
        p.vy -= velocityDrop;
        p.tilt += p.spin * DT;
      }
      if (p.y <= cabinY + 0.025) {
        p.y = cabinY + 0.025;
        p.vy = cabinV;
        p.spin = 0;
        p.supported = tick >= end;
      }
    }
    const priorPoses = people.map((h) => h.pose);
    for (const h of people) {
      if (h.attached && tick < end) {
        h.y = cabinY;
        h.vy = cabinV;
        holdPose(h, floor);
        continue;
      }
      h.attached = false;
      h.priorY = h.y;
      const oldY = h.y;
      h.y += h.vy * DT - fallDistance;
      const rising = h.vy > 0;
      h.vy -= velocityDrop;
      if (h === player && h.escaped && rising && h.vy <= 0) events.push("apex");
      h.x += h.vx * DT;
      const wall = Math.sign(h.x);
      // Above the roof the shaft has its own, wider pair of walls.
      const wallLimit = h.y >= cabinY + GEOMETRY.roof ? 1.42 : 1.05;
      if (Math.abs(h.x) > wallLimit) {
        h.x = wall * wallLimit;
        strike(h, Math.abs(h.vx), "wall", 2);
        h.vx *= -0.17;
      }
      const panelIndex = Math.max(
        0,
        Math.min(2, Math.floor((h.x + 1.2) / 0.8)),
      );
      const p = panels[panelIndex],
        head = crownHeight(h);
      const relative =
        !p.broken && !h.above
          ? roofRelativeSpeed(
              oldPanelY[panelIndex] - oldY - head,
              h.vy + velocityDrop,
              h.vy,
              cabinStartV,
              movingSeconds,
              h.y + head >= p.y,
            )
          : null;
      if (relative !== null) {
        // The moving panel is tested against the swept head before applying a rigid response.
        const contact = roofContact(relative, h.massKg);
        if (contact.broken) {
          p.broken = true;
          p.vy = h.vy + 0.9;
          p.spin = 1.4;
          p.y = h.y + head + 0.012;
          h.vy -= contact.loss;
          h.escaped = true;
          strike(h, contact.injurySpeed, "ceiling", 4.5);
          events.push("break");
        } else {
          h.y = Math.min(h.y, p.y - head);
          h.vy -= contact.loss;
          strike(h, relative, "ceiling", 2.7);
        }
      }
      if (
        !h.supported &&
        p.broken &&
        h.y + h.heightM * 0.5 > cabinY + GEOMETRY.roof
      ) {
        h.trackingFlight = true;
        h.escaped = true;
      }
      if (h.y >= cabinY + GEOMETRY.roof) h.above = true;
      if (
        h.trackingFlight &&
        !h.longFlight &&
        h.y - cabinY - GEOMETRY.roof >= 20
      ) {
        h.longFlight = true;
        if (h === player) events.push("farFlight");
      }
      if (
        h === player &&
        h.trackingFlight &&
        h.vy < cabinV &&
        h.priorY - cabinAt(floor, tick - 1, gravity) > GEOMETRY.roof + 1 &&
        h.y - cabinY <= GEOMETRY.roof + 1
      )
        events.push("reentry");
      let support = cabinY;
      // A displaced rider can descend onto the next thin ceiling sheet.
      // It gives way under their weight; it is not a permanent platform.
      if (h.above && h.vy <= cabinV && h.y <= cabinY + GEOMETRY.roof + 0.04) {
        if (!p.broken) {
          p.broken = true;
          p.vy = h.vy;
          p.spin = -1.4;
          events.push("break");
        }
        if (h.y < cabinY + GEOMETRY.roof) h.above = false;
      }
      const carrier = h.supportId === null ? undefined : people[h.supportId];
      const riding =
        carrier?.supported &&
        Math.abs(h.z - carrier.z) < 0.29 &&
        Math.abs(h.x - (carrier.x - Math.sin(carrier.tilt) * carrier.heightM)) <
          0.36;
      if (carrier && riding)
        support = Math.max(support, carrier.y + crownHeight(carrier));
      else h.supportId = null;
      if (h.y <= support + 0.000001 && h.vy <= cabinV + 0.0001) {
        const speed = Math.max(0, cabinV - h.vy);
        if (!h.supported || tick === end) {
          h.landing += speed * h.massKg;
          strike(h, speed, h.escaped ? "return" : "floor", 4.4);
          touchDown(h, speed, support);
        }
        h.y = support;
        h.vy = cabinV;
        h.supported = true;
        h.vx *= 0.88;
        if (p.broken) h.above = false;
      } else h.supported = false;
      if (
        p.broken &&
        p.z === 0 &&
        p.vy < h.vy &&
        oldPanelY[panelIndex] >= oldY + head &&
        p.y < h.y + head &&
        !p.supported
      ) {
        strike(h, (h.vy - p.vy) * 0.025, "debris", 1.5);
        // Thin loose sheets glance off a shoulder into the side of the shaft.
        p.z = 0.85;
      }
      if (
        !h.alive ||
        (h.footContactTick !== null && totalSeverity(h.injury) > 2)
      )
        h.footContactTick = null;
      const tiltTarget =
        h.supported && h.hit && h.footContactTick === null
          ? Math.min(1.44, h.raw * 0.015)
          : 0;
      h.spin += ((tiltTarget - h.tilt) * 36 - h.spin * 9) * DT;
      h.tilt += h.spin * DT;
      const targetKnee = h.supported
        ? h.hit
          ? 0.1 + Math.min(0.9, h.raw * 0.012)
          : 0.08
        : 0.24;
      h.kneeSpeed += ((targetKnee - h.knee) * 70 - h.kneeSpeed * 12) * DT;
      const wallImpact = confineBody(h, wallLimit);
      if (wallImpact > 0.1) strike(h, wallImpact, "wall", 3.2);
      if (h.supported && h.footContactTick !== null) {
        const nextKnee = recoveryKnee(tick - h.footContactTick, h.contactSpeed);
        h.kneeSpeed = (nextKnee - h.knee) / DT;
        h.knee = nextKnee;
      } else {
        h.knee = Math.max(0, h.knee + h.kneeSpeed * DT);
      }
      h.hip = 0.5 * h.knee + 0.45 * h.tilt;
      h.arm = Math.min(
        1.4,
        Math.abs(h.spin) * 0.4 + h.knee * 0.55 + (h.supported ? 0 : 0.45),
      );
      h.pose = h.supported
        ? h.hit
          ? h.alive && h.raw < 45
            ? "impact"
            : "down"
          : "stand"
        : h.vy - cabinV > 0
          ? "jump"
          : "fall";
    }
    for (let i = 0; i < people.length; i++)
      for (let k = i + 1; k < people.length; k++) {
        const a = people[i],
          b = people[k];

        const [upper, lower] = a.y > b.y ? [a, b] : [b, a];
        const crown = crownHeight(lower);
        const separation = upper.y - lower.y;
        if (
          Math.abs(upper.x - (lower.x - Math.sin(lower.tilt) * lower.heightM)) <
            0.36 &&
          Math.abs(b.z - a.z) < 0.29 &&
          separation >= crown - 0.2 &&
          separation <= crown + 0.002 &&
          upper.vy <= lower.vy &&
          upper.priorY >= lower.priorY + crown - 0.03
        ) {
          const approach = lower.vy - upper.vy;
          if (approach > 0.4) {
            strike(upper, approach * 0.65, "passenger", 2);
            strike(lower, approach * 0.55, "passenger", 2);
          }
          if (lower.supported && (!upper.supported || upper.trackingFlight))
            touchDown(upper, approach, lower.y + crown);
          upper.y = lower.y + crown;
          upper.vy = lower.vy;
          upper.supported = lower.supported;
          upper.supportId = lower === a ? i : k;
          if (lower.supported) {
            upper.vx *= 0.88;
            // A head/shoulder contact transmits load, then the rider slips
            // toward the open side of the cabin instead of balancing indefinitely.
            const outward = lower.z < 0.025 ? 1 : -1;
            upper.z += outward * DT * 0.65;
          }
          if (lower.supported && tick >= end && lower.alive) {
            // Sustained load above a quiet standing preload is applied per second.
            const added = compressionDamage(
              lower.injury,
              upper.massKg,
              lower.massKg,
              DT,
              passengerDamageScale,
            );
            lower.raw += added;
            lower.alive = isAlive(lower.injury);
            lower.cause = "passenger";
          }
          continue;
        }
        const contact = separateRiders(a, b, cabinY);
        if (contact && contact.approach > 0) {
          const approach = contact.approach;
          const kick = approach / (1 / a.massKg + 1 / b.massKg);
          a.vx -= (kick / a.massKg) * contact.nx;
          b.vx += (kick / b.massKg) * contact.nx;
          const speed = approach + Math.abs(a.vy - b.vy) * 0.16;
          strike(a, speed, "passenger", 2.2);
          strike(b, speed, "passenger", 2.2);
        }
      }
    // Project remaining three-body overlap without issuing a second impact.
    if (people.length === 3) {
      for (let pass = 0; pass < 3; pass++)
        for (let i = 0; i < people.length; i++)
          for (let j = i + 1; j < people.length; j++) {
            const a = people[i],
              b = people[j];
            if (Math.abs(a.y - b.y) >= crownHeight(a.y < b.y ? a : b) - 0.002)
              continue;
            separateRiders(a, b, cabinY);
          }
    }
    if (
      people.some(
        (h) =>
          !Number.isFinite(h.y + h.x + h.vy + h.tilt) || Math.abs(h.y) > 20000,
      ) ||
      tick > LIMIT
    )
      return finish("technical_abort");
    for (const h of people) {
      if (!h.supported) h.footContactTick = null;
      // A rider can also receive the fatal hit from debris or another rider
      // after making an initially survivable landing.
      if (tick >= end && h.hit && h.supported && !h.alive && !h.landingMotion)
        releaseBody(h, Math.max(h.contactSpeed, Math.abs(h.vy - cabinV)), h.y);
    }
    if (people.some(h => h.landingMotion)) {
      // Use the same instant for both sides of a collision, including in a replay.
      const volumes = people.map(h => {
        if (h.landingMotion) {
          const { points } = h.landingMotion;
          return [points.hipL, points.hipR, points.shoulderL, points.shoulderR, points.head].map(
            ({x,y,z,r}) => ({x,y,z,radius:r}),
          );
        }
        const scale = h.heightM / 1.75;
        return [.23, .62, .95, 1.26, 1.59].map((level): LandingBody => ({
          x: h.x - Math.sin(h.tilt) * level * scale,
          y: h.y - cabinY + Math.cos(h.tilt) * level * scale,
          z: h.z, radius: (level >= 1.59 ? .14 : .21) * scale,
        }));
      });
      people.forEach((h, i) => {
        if (h.landingMotion) advanceLanding(h.landingMotion, volumes.flatMap((v, j) => i === j ? [] : v));
      });
    }
    // A trial closes on the player's landing. Other bodies can still collide
    // with the player until then, but their own flights never delay the result.
    const resting =
      tick >= end && hasLanded(player) && player.raw === damageAtStart;
    quiet = resting ? quiet + 1 : 0;
    if (quiet >= quietTicks - 30) {
      for (const h of people) {
        if (!hasLanded(h)) continue;
        const level = totalSeverity(h.injury);
        h.pose =
          !h.alive || level >= 3 ? "down" : level > 0 ? "aching" : "relief";
      }
    }
    for (const [i, h] of people.entries()) {
      if (h.pose !== priorPoses[i]) {
        h.previousPose = priorPoses[i];
        h.poseTick = tick;
      }
    }
    if (quiet >= quietTicks || (firstLanding !== null && tick - firstLanding >= maxLandingTicks))
      return finish("settled");
    return null;
  }
  return {
    // Before the first input, riders in distinct slots ride the intact cabin.
    // A forecast can start at that exact state and then use the normal solver.
    advanceAttached(target: number) {
      if (
        tick !== 0 ||
        jumpTick !== null ||
        !inputValid ||
        player.spent ||
        new Set(people.map((h) => h.slotId)).size !== people.length
      )
        return;
      const first = Math.min(
        target,
        end - 1,
        ...input.passengers.map((p) => p.jumpTick ?? end),
      );
      if (!Number.isInteger(first) || first <= 0) return;
      tick = first;
      cabinY = cabinAt(floor, tick, gravity);
      const velocity = -gravity * tick * DT;
      for (const h of people) {
        h.y = cabinY;
        h.vy = velocity;
      }
      for (const p of panels) {
        p.y = cabinY + GEOMETRY.roof;
        p.vy = velocity;
      }
    },
    get alive() {
      return player.alive;
    },
    get stepEvents(): readonly string[] {
      return events;
    },
    get tick() {
      return tick;
    },
    get closed() {
      return closed;
    },
    get inputClosed() {
      return closed || player.spent || !player.alive || tick >= end;
    },
    closeInput() {
      player.spent = true;
    },
    get outcome() {
      return outcome;
    },
    step,
    jump: () => launch(player),
    queueJump: (at: number) =>
      at === tick ? launch(player) : ("closed" as const),
    frame,
    getFrame: frame,
    dispose() {
      closed = true;
    },
  };
}

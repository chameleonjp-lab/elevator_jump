import {
  effectiveRatio,
  generatePassengers,
  getReference,
  healthyInjury,
  severity,
} from "../physics/session";
import type {
  Experiment,
  Key,
  Mode,
  PhysicalOutcome,
  Run,
  Stage,
  Trial,
} from "./types";

export const RULESET = "ej-2";
export { physicsVersion as PHYSICS } from "../physics/calibration";
export const MIN_FLOOR = 6;
export const BASES = [6, 7, 8, 10, 20, 30, 50, 80, 100];
export const PARTS = [
  "head",
  "neck",
  "chest",
  "abdomen",
  "hip",
  "spine",
  "leftArm",
  "leftForearm",
  "leftHand",
  "rightArm",
  "rightForearm",
  "rightHand",
  "leftThigh",
  "leftShin",
  "leftFoot",
  "rightThigh",
  "rightShin",
  "rightFoot",
];
export const STATES = ["healthy", "mild", "moderate", "severe", "critical"];
export const DEFAULT_EXPERIMENT: Experiment = {
  floor: 30,
  count: 1,
  limit: 3,
  initial: 0,
  carry: false,
  seed: 1,
};
export function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
function random(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let x = Math.imul(n ^ (n >>> 15), 1 | n);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
export function validExperiment(e: Experiment) {
  const between = (v: number, min: number, max: number) =>
    Number.isInteger(v) && v >= min && v <= max;
  return (
    between(e.floor, MIN_FLOOR, 300) &&
    between(e.count, 1, 3) &&
    (e.limit === null || between(e.limit, 1, 99)) &&
    between(e.initial, 0, 2) &&
    between(e.seed, 0, 4294967295) &&
    typeof e.carry === "boolean"
  );
}
function experimentStage(e: Experiment): Stage {
  return {
    index: 0,
    base: e.floor,
    floor: e.floor,
    passengers: generatePassengers(e.seed, 0, e.count, e.floor),
  };
}
export function makeStages(mode: "normal" | "hard", seed: number): Stage[] {
  const next = random(seed);
  return BASES.map((base, index) => {
    const low = Math.max(MIN_FLOOR, base - 3),
      floor = low + Math.floor(next() * (base + 4 - low)),
      count = mode === "hard" ? 2 + Math.floor(next() * 2) : 1;
    return {
      index,
      base,
      floor,
      passengers: generatePassengers(seed, index, count, floor),
    };
  });
}
function initial(e: Experiment) {
  const v = healthyInjury();
  if (e.initial) {
    v[5] = e.initial === 1 ? 2 : 5;
    v[13] = e.initial === 1 ? 10 : 35;
  }
  return v;
}
export function createRun(
  mode: Mode,
  name: string,
  seed: number,
  experiment = { ...DEFAULT_EXPERIMENT },
): Run {
  if (!validExperiment(experiment)) throw Error("invalid");
  return {
    id: crypto.randomUUID(),
    mode,
    name:
      mode === "experiment"
        ? ""
        : Array.from(name.trim()).slice(0, 20).join(""),
    seed: mode === "experiment" ? experiment.seed : seed,
    experiment: { ...experiment },
    stages:
      mode === "experiment"
        ? [experimentStage(experiment)]
        : makeStages(mode, seed),
    stageIndex: 0,
    entry: mode === "experiment" ? initial(experiment) : healthyInjury(),
    active: null,
    history: [],
    score: 0,
    failures: 0,
    clears: 0,
    endReason: null,
    started: Date.now(),
    retiring: false,
  };
}
export function changeExperiment(r: Run, e: Experiment) {
  if (
    r.mode !== "experiment" ||
    r.active ||
    r.endReason ||
    !validExperiment(e) ||
    (e.limit !== null && e.limit <= r.history.length)
  )
    return false;
  if (!e.carry || e.initial !== r.experiment.initial) r.entry = initial(e);
  r.experiment = { ...e };
  r.stages = [experimentStage(e)];
  return true;
}
export function beginAttempt(r: Run, forceN: number): Trial {
  if (
    r.active ||
    r.endReason ||
    !Number.isInteger(forceN) ||
    forceN < 0 ||
    forceN > 200000
  )
    throw Error("invalid");
  const stage = r.stages[r.stageIndex];
  r.active = {
    key: {
      runId: r.id,
      stageIndex: r.stageIndex,
      attemptId: crypto.randomUUID(),
    },
    stage,
    experiment: r.mode === "experiment" ? { ...r.experiment } : undefined,
    entry: [...r.entry],
    forceN,
    effectiveForceN: forceN * effectiveRatio(r.entry),
    reference: getReference(stage.floor, r.entry),
  };
  return r.active;
}
export function pointsForTiming(t: number | null) {
  if (t === null) return 0;
  const d = Math.abs(t);
  return d <= 3 ? 400 : d <= 9 ? 300 : d <= 18 ? 200 : d <= 36 ? 100 : 0;
}
export function totalScore(points: number, failures: number) {
  return Math.max(0, points - 500 * failures);
}
export function scoreTitle(n: number) {
  return "title" + [2000, 4000, 6000, 8000, 9000].filter((b) => n >= b).length;
}
export function retire(r: Run) {
  if (r.endReason) return;
  r.retiring = true;
  if (!r.active) r.endReason = "retired";
}
export function forceGuidance(ratio: number) {
  if (ratio < 0.6) return "increaseLarge";
  if (ratio < 0.85) return "increase";
  if (ratio < 0.98) return "increaseLittle";
  if (ratio <= 1.02) return "holdForce";
  if (ratio <= 1.18) return "decreaseLittle";
  if (ratio <= 1.6) return "decrease";
  return "decreaseLarge";
}
export function applyOutcome(r: Run, key: Key, o: PhysicalOutcome): boolean {
  const t = r.active;
  if (
    !t ||
    key.runId !== r.id ||
    key.stageIndex !== t.key.stageIndex ||
    key.attemptId !== t.key.attemptId
  )
    return false;
  r.active = null;
  if (o.kind === "technical_abort") {
    if (r.retiring) r.endReason = "retired";
    return true;
  }
  const diff = o.timingErrorTicks,
    timingPoints = pointsForTiming(diff),
    injuryPoints = [600, 500, 350, 200, 50][severity(o.newDamage)];
  const timingHint =
    diff === null
      ? "noInput"
      : Math.abs(diff) <= 9
        ? "near"
        : diff < 0
          ? diff < -36
            ? "early"
            : "slightlyEarly"
          : diff > 36
            ? "late"
            : "slightlyLate";
  const ratio = t.forceN / Math.max(1, t.reference.forceN);
  const forceHint = forceGuidance(ratio);
  const score = o.alive ? timingPoints + injuryPoints : 0;
  r.history.push({
    trial: t,
    outcome: o,
    score,
    timingPoints,
    injuryPoints,
    timingHint,
    forceHint,
  });
  if (o.alive) r.clears++;
  else r.failures++;
  if (r.mode === "experiment") {
    r.entry = r.experiment.carry
      ? o.alive
        ? [...o.injuryAfter]
        : t.entry
      : initial(r.experiment);
    if (r.experiment.limit !== null && r.history.length >= r.experiment.limit)
      r.endReason = "experimentEnd";
  } else {
    r.score = totalScore(
      r.history.reduce((n, a) => n + a.score, 0),
      r.failures,
    );
    if (o.alive) {
      r.entry = r.mode === "hard" ? [...o.injuryAfter] : healthyInjury();
      if (r.clears === 9) r.endReason = "allClear";
      else r.stageIndex++;
    } else if (r.failures >= 3) r.endReason = "gameOver";
  }
  if (r.retiring && !r.endReason) r.endReason = "retired";
  return true;
}

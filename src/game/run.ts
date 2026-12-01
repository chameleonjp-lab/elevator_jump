import { occupantCount } from "../physics/clock";
import { seededRandom } from "./random";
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

export const RULESET = "ej-5";
export const clearPoints = (mode: Mode) => mode === "hard" ? 800 : 500;
export const maxScore = (mode: Mode) => clearPoints(mode) * 9;
export const FAILURE_PENALTY = 500;
export { physicsVersion as PHYSICS } from "../physics/calibration";
export const MIN_FLOOR = 6;
const normalFloors = [
  [7, 12], [9, 15], [18, 28], [34, 42], [48, 56],
  [63, 72], [75, 91], [95, 103], [110, 125],
] as const;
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
  initial: 0,
  carry: false,
};
export function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
export function validExperiment(e: Experiment) {
  const between = (v: number, min: number, max: number) =>
    Number.isInteger(v) && v >= min && v <= max;
  return (
    between(e.floor, MIN_FLOOR, 300) &&
    between(e.count, 1, 3) &&
    between(e.initial, 0, 2) &&
    typeof e.carry === "boolean"
  );
}
function experimentStage(e: Experiment, seed: number): Stage {
  return {
    index: 0,
    base: e.floor,
    floor: e.floor,
    passengers: generatePassengers(seed, 0, e.count, e.floor),
  };
}
export function makeStages(mode: "normal" | "hard", seed: number): Stage[] {
  const next = seededRandom(seed);
  if (mode === "hard") {
    let floor = 15;
    return Array.from({ length: 9 }, (_, index) => {
      if (index > 0) floor += 20 + Math.floor(next() * 6);
      const hardOccupants = next() < 0.5 ? 2 : 3;
      return {
        index,
        base: floor,
        floor,
        hardOccupants,
        passengers: generatePassengers(
          seed, index, hardOccupants, floor, hardOccupants,
        ),
      };
    });
  }
  return normalFloors.map(([low, high], index) => {
    const floor = low + Math.floor(next() * (high - low + 1));
    return {
      index,
      base: floor,
      floor,
      passengers: [],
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
    seed,
    experiment: { ...experiment },
    stages:
      mode === "experiment"
        ? [experimentStage(experiment, seed)]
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
  if (r.mode !== "experiment" || r.active || r.endReason || !validExperiment(e))
    return false;
  if (!e.carry || e.initial !== r.experiment.initial) r.entry = initial(e);
  r.experiment = { ...e };
  r.stages = [experimentStage(e, r.seed)];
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
    reference: getReference(stage.floor, r.entry, occupantCount(stage)),
  };
  return r.active;
}
export function pointsForTiming(t: number | null) {
  if (t === null) return 0;
  const d = Math.abs(t);
  return d <= 3 ? 400 : d <= 9 ? 300 : d <= 18 ? 200 : d <= 36 ? 100 : 0;
}
const injuryPercent = [0, 5, 15, 30, 50] as const;
export function injuryDeduction(mode: Mode, grade: number) {
  return clearPoints(mode) * injuryPercent[grade] / 100;
}
export function scoreTitle(n: number, mode: Mode) {
  const maximum = maxScore(mode);
  return "title" + [20, 40, 60, 80, 95].filter(percent => n * 100 >= maximum * percent).length;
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
    timingPoints = pointsForTiming(diff);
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
  const score = o.alive
    ? clearPoints(r.mode) - injuryDeduction(r.mode, severity(o.newDamage))
    : r.mode === "experiment" ? 0 : -FAILURE_PENALTY;
  r.history.push({
    trial: t,
    outcome: o,
    score,
    timingPoints,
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
  } else {
    // Keep earlier failures in the history even when the displayed total reaches zero.
    r.score = Math.max(0, r.history.reduce((sum, row) => sum + row.score, 0));
    r.entry = healthyInjury();
    if (o.alive) {
      if (r.clears === 9) r.endReason = "allClear";
      else r.stageIndex++;
    } else if (r.failures >= 3) r.endReason = "gameOver";
  }
  if (r.retiring && !r.endReason) r.endReason = "retired";
  return true;
}

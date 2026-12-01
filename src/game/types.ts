export type Mode = "normal" | "hard" | "experiment";
export interface Experiment {
  floor: number;
  count: number;
  initial: number;
  carry: boolean;
}
export interface Passenger {
  id: string;
  massKg: number;
  heightM: number;
  slotId: number;
  jumpTick: number | null;
  forceN: number;
}
export type HardOccupants = 2 | 3;
export interface Stage {
  hardOccupants?: HardOccupants;
  index: number;
  base: number;
  floor: number;
  passengers: Passenger[];
}
export interface Key {
  runId: string;
  stageIndex: number;
  attemptId: string;
}
export interface Trial {
  experiment?: Experiment;
  key: Key;
  stage: Stage;
  forceN: number;
  effectiveForceN: number;
  entry: number[];
  reference: { tick: number; forceN: number; survivalReachable: boolean };
}
export interface Settled {
  escapedRoof?: boolean;
  kind: "settled";
  alive: boolean;
  injuryAfter: number[];
  newDamage: number;
  timingErrorTicks: number | null;
  cause: string;
  endTick: number;
  jumpTick: number | null;
}
export type PhysicalOutcome =
  | Settled
  | { kind: "technical_abort"; reason?: string };
export interface RecordRow {
  trial: Trial;
  outcome: Settled;
  score: number;
  timingPoints: number;
  timingHint: string;
  forceHint: string;
}
export type End = "allClear" | "gameOver" | "experimentEnd" | "retired";
export interface Run {
  id: string;
  name: string;
  mode: Mode;
  seed: number;
  stages: Stage[];
  stageIndex: number;
  entry: number[];
  active: Trial | null;
  history: RecordRow[];
  score: number;
  failures: number;
  clears: number;
  endReason: End | null;
  started: number;
  retiring: boolean;
  experiment: Experiment;
}

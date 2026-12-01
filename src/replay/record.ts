import type { CabinPowerPlan } from "../game/cabin-power";
import { HZ } from "../physics/clock";
import type { FallCue, FallMood } from "../game/fall-dialogue";
import type { RecordRow } from "../game/types";
import { createSimulation } from "../physics/session";
export type Simulation = ReturnType<typeof createSimulation>;
export type Frame = ReturnType<Simulation["frame"]>;
export class Recording {
  constructor(
    readonly power?: CabinPowerPlan,
    readonly fallCues: FallCue[] = [],
  ) {}
  fallCueAt(tick: number) {
    for (let i = this.fallCues.length - 1; i >= 0; i--) {
      if (this.fallCues[i].tick <= tick) return this.fallCues[i];
    }
  }
  frames: Frame[] = [];
  sample(session: Simulation, terminal = false) {
    if (!terminal && session.tick % 4 !== 0 && session.stepEvents.length === 0)
      return;
    const f = session.frame(),
      last = this.frames.at(-1);
    if (last?.tick === f.tick) this.frames[this.frames.length - 1] = f;
    else this.frames.push(f);
  }
  private index(tick: number) {
    let lo = 0,
      hi = this.frames.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (this.frames[mid].tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  at(tick: number) {
    return this.frames[this.index(tick)];
  }
  eventsBetween(start: number, end: number) {
    const events: string[] = [];
    for (
      let i = this.index(start) + 1;
      i < this.frames.length && this.frames[i].tick <= end;
      i++
    ) {
      events.push(...this.frames[i].events);
    }
    return events;
  }
}

// History entries have limited space. The recorded inputs reproduce the replay
// when the browser discards the game document while the X composer is open.
export function restoreRecording(
  row: RecordRow | undefined,
  initialMotionTick: number,
  power: Recording["power"],
  cues: FallCue[] | { mood: FallMood; index: number } | undefined,
) {
  // Older shared results stored a single remark starting 0.7 seconds into the fall.
  const recording = new Recording(power, Array.isArray(cues) ? cues : cues ? [{ ...cues, tick: .7 * HZ }] : []);
  if (!row) return recording;
  const { trial, outcome } = row;
  const sim = createSimulation({
    floor: trial.stage.floor,
    hardOccupants: trial.stage.hardOccupants,
    passengers: trial.stage.passengers,
    injury: trial.entry,
    forceN: trial.forceN,
    motionOffset: initialMotionTick,
  });
  try {
    recording.sample(sim);
    while (!sim.closed && sim.tick < outcome.endTick) {
      if (sim.tick === outcome.jumpTick) {
        sim.jump();
        recording.sample(sim, true);
      }
      const terminal = sim.step();
      recording.sample(sim, Boolean(terminal));
    }
  } finally {
    sim.dispose();
  }
  return recording;
}

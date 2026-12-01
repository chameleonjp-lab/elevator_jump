import type { CabinPowerPlan } from "../game/cabin-power";
import type { FallMood } from "../game/fall-dialogue";
import type { createSimulation } from "../physics/session";
export type Simulation = ReturnType<typeof createSimulation>;
export type Frame = ReturnType<Simulation["frame"]>;
export class Recording {
  constructor(
    readonly power?: CabinPowerPlan,
    readonly fallLine?: { mood: FallMood; index: number },
  ) {}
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

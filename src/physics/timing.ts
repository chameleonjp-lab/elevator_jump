import {
  createSimulation,
  effectiveRatio,
  getReference,
  type AttemptInput,
} from "./session";

import { occupantCount } from "./clock";

export type TimingInput = Pick<
  AttemptInput,
  "floor" | "passengers" | "injury" | "hardOccupants"
> & { effectiveForceN: number };

// The simulator applies injury during takeoff. Convert back once at its boundary.
// Use the same passengers, incoming injuries, collisions and settlement as play.
export function survivesAt(input: TimingInput, tick: number) {
  const reference = getReference(
    input.floor,
    input.injury,
    occupantCount(input),
  );
  const sim = createSimulation(
    {
      ...input,
      forceN: Math.round(input.effectiveForceN / effectiveRatio(input.injury)),
    },
    reference,
  );
  try {
    sim.advanceAttached(tick);
    while (sim.tick < tick && !sim.inputClosed) sim.step();
    if (sim.tick !== tick || sim.jump() !== "accepted") return false;
    while (sim.alive && !sim.closed) sim.step();
    return sim.outcome?.alive === true;
  } finally {
    sim.dispose();
  }
}

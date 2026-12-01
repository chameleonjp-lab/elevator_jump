import { createSimulation, getReference, type AttemptInput } from "./session";

import { occupantCount } from "./clock";

export type TimingInput = Pick<
  AttemptInput,
  "floor" | "passengers" | "injury" | "hardOccupants"
>;

// The cue answers whether timing alone works at the calibrated strength.
// Use the same passengers, incoming injuries, collisions and settlement as play.
export function survivesAt(input: TimingInput, tick: number) {
  const reference = getReference(
    input.floor,
    input.injury,
    occupantCount(input),
  );
  const sim = createSimulation(
    { ...input, forceN: reference.forceN },
    reference,
  );
  sim.advanceAttached(tick);
  while (sim.tick < tick && !sim.inputClosed) sim.step();
  if (sim.tick !== tick || sim.jump() !== "accepted") return false;
  while (sim.alive && !sim.closed) sim.step();
  return sim.outcome?.alive === true;
}

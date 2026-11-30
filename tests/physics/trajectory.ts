import {
  createSimulation,
  healthyInjury,
  type Passenger,
} from "../../src/physics/session";
export function trajectory(
  floor: number,
  forceN: number,
  at: number | null,
  injury = healthyInjury(),
  passengers: Passenger[] = [],
) {
  const sim = createSimulation(
    { floor, forceN, injury, passengers },
    { tick: at ?? 0 },
  );
  let breakTick: number | null = null,
    apex = -Infinity,
    upAfterBreak = false,
    previous = sim.frame().people[0].y;
  const events = new Set<string>();
  while (!sim.closed) {
    if (sim.tick === at) sim.jump();
    sim.step();
    const frame = sim.frame(),
      y = frame.people[0].y;
    for (const e of frame.events) events.add(e);
    if (frame.panels.some((p) => p.broken)) {
      breakTick ??= sim.tick;
      upAfterBreak ||= y > previous + 0.01;
    }
    previous = y;
    apex = Math.max(apex, y);
  }
  return { result: sim.outcome!, breakTick, apex, upAfterBreak, events };
}

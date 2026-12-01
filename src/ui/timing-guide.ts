import { stopTick, occupantCount } from "../physics/clock";
import { survivesAt, type TimingInput } from "../physics/timing";

export function timingGuide(input: TimingInput) {
  const ticks = new Int8Array(stopTick(input.floor, occupantCount(input))).fill(-1);
  let worker: Worker | undefined;
  try {
    worker = new Worker(
      new URL("../physics/timing.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = ({ data }) => ticks.set(data.values, data.first);
    worker.postMessage(input);
  } catch {
    /* The current frame can still be measured locally. */
  }
  return {
    at(tick: number) {
      if (tick < 0 || tick >= ticks.length) return false;
      if (ticks[tick] < 0) ticks[tick] = Number(survivesAt(input, tick));
      return ticks[tick] === 1;
    },
    dispose() {
      worker?.terminate();
    },
  };
}

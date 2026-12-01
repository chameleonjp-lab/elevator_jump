import { stopTick, occupantCount } from "../physics/clock";
import { type TimingInput } from "../physics/timing";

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
    /* Unknown frames stay unlit if workers are unavailable. */
  }
  return {
    at(tick: number) {
      if (tick < 0 || tick >= ticks.length) return false;
      return ticks[tick] === 1;
    },
    dispose() {
      worker?.terminate();
    },
  };
}

import { stopTick, occupantCount } from "./clock";
import { survivesAt, type TimingInput } from "./timing";

self.onmessage = ({ data }: MessageEvent<TimingInput>) => {
  const end = stopTick(data.floor, occupantCount(data));
  // Deliver small batches so the first playable frames are available early.
  for (let first = 0; first < end; first += 12) {
    const values = Array.from({ length: Math.min(12, end - first) }, (_, i) =>
      Number(survivesAt(data, first + i)),
    );
    self.postMessage({ first, values });
  }
  self.close();
};

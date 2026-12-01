import { getReference } from "./session";
import { stopTick, occupantCount } from "./clock";
import { survivesAt, type TimingInput } from "./timing";

self.onmessage = ({ data }: MessageEvent<TimingInput>) => {
  const end = stopTick(data.floor, occupantCount(data));
  // Deliver small batches so the first playable frames are available early.
  const reference = getReference(data.floor, data.injury, occupantCount(data));
  const batches = Array.from({ length: Math.ceil(end / 12) }, (_, i) => i * 12);
  batches.sort(
    (a, b) =>
      Math.abs(a + 6 - reference.tick) - Math.abs(b + 6 - reference.tick),
  );
  for (const first of batches) {
    const values = Array.from({ length: Math.min(12, end - first) }, (_, i) =>
      Number(survivesAt(data, first + i)),
    );
    self.postMessage({ first, values });
  }
  self.close();
};

import { afterEach, expect, it, vi } from "vitest";
import { GameAudio } from "../../src/audio/events";

afterEach(() => vi.unstubAllGlobals());
function device() {
  const starts: number[] = [],
    ends: number[] = [];
  const gain = {
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime: vi.fn(),
  };
  const ctx = {
    state: "running",
    currentTime: 1,
    destination: {},
    createGain: () => ({ gain, connect() {}, disconnect() {} }),
    createOscillator: () => ({
      frequency: gain,
      connect() {},
      disconnect() {},
      start(t: number) {
        starts.push(t);
      },
      stop(t?: number) {
        if (t !== undefined) ends.push(t);
      },
    }),
  };
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal(
    "AudioContext",
    class {
      constructor() {
        return ctx;
      }
    },
  );
  const audio = new GameAudio();
  audio.unlock();
  return { audio, ctx, starts, ends, gain };
}
it("waits for both the clear fanfare and the new-record sound before starting background music", () => {
  const { audio, ctx, starts, ends } = device();
  audio.summaryResult("allClear", 5, true);
  const voices = starts.length,
    finish = Math.max(...ends);
  expect(finish - 1).toBeGreaterThan(3.5);
  audio.update("result");
  expect(starts).toHaveLength(voices);
  ctx.currentTime = finish + 0.1;
  audio.update("result");
  expect(starts.length).toBeGreaterThan(voices);
});
it("respects mute and master volume for a perfect jump and keeps a failed cue shorter", () => {
  const { audio, starts, ends, gain } = device();
  audio.volume = 0.2;
  expect(gain.setTargetAtTime).toHaveBeenCalledWith(0.2, 1, 0.015);
  audio.enabled = false;
  audio.attemptResult(true, 400);
  expect(starts).toHaveLength(0);
  audio.enabled = true;
  audio.attemptResult(true, 400);
  const perfect = Math.max(...ends) - 1;
  expect(perfect).toBeGreaterThan(1.8);
  ends.length = 0;
  audio.attemptResult(false, 400);
  expect(Math.max(...ends) - 1).toBeLessThan(perfect);
});

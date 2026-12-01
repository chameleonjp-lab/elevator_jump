import { afterEach, expect, it, vi } from "vitest";
import { GameAudio } from "../../src/audio/events";

afterEach(() => vi.unstubAllGlobals());
function device() {
  const starts: number[] = [],
    ends: number[] = [];
  const gain = {
    cancelScheduledValues() {},
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime: vi.fn(),
  };
  const trackStart = vi.fn(), trackStop = vi.fn();
  const download = vi.fn(async () => new Response(new ArrayBuffer(8)));
  vi.stubGlobal("fetch", download);
  const ctx = {
    state: "running",
    currentTime: 1,
    destination: {},
    decodeAudioData: async () => ({ duration: 100 }),
    createBufferSource: () => ({
      start: trackStart, stop: trackStop, connect() {}, disconnect() {},
    }),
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
  return { audio, ctx, starts, ends, gain, trackStart, trackStop, download };
}
it("waits for the clear fanfare and new-record sound before resuming the track", async () => {
  const { audio, ctx, ends, trackStart, trackStop } = device();
  await vi.waitFor(() => {
    audio.updateMusic("game");
    expect(trackStart).toHaveBeenCalledTimes(1);
  });
  ctx.currentTime = 3;
  audio.summaryResult("allClear", 5, true);
  expect(trackStop).toHaveBeenCalledTimes(1);
  const finish = Math.max(...ends);
  expect(finish - 3).toBeGreaterThan(3.5);
  ctx.currentTime = finish - 0.1;
  audio.updateMusic("menu");
  expect(trackStart).toHaveBeenCalledTimes(1);
  ctx.currentTime = finish + 0.1;
  audio.updateMusic("menu");
  expect(trackStart).toHaveBeenLastCalledWith(ctx.currentTime, 2);
});
it("uses the current mix after loading and changes volume without restarting", async () => {
  const { audio, gain, ctx, trackStart, trackStop, download } = device();
  audio.updateMusic("menu");
  audio.enabled = false;
  await Promise.resolve();
  audio.updateMusic(null);
  expect(trackStart).not.toHaveBeenCalled();
  audio.enabled = true;
  await vi.waitFor(() => {
    audio.updateMusic("game");
    expect(trackStart).toHaveBeenCalledTimes(1);
  });
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(0.3, 1, 0.08);
  ctx.currentTime = 4;
  audio.updateMusic("menu");
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 4, 0.08);
  expect(trackStart).toHaveBeenCalledTimes(1);
  expect(download).toHaveBeenCalledTimes(1);
  vi.stubGlobal("document", { hidden: true });
  audio.updateMusic("menu");
  expect(trackStop).toHaveBeenCalledTimes(1);
  vi.stubGlobal("document", { hidden: false });
  ctx.currentTime = 10;
  audio.updateMusic("menu");
  expect(trackStart).toHaveBeenLastCalledWith(10, 3);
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

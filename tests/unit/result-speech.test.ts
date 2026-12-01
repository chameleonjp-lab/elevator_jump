import { afterEach, expect, it, vi } from "vitest";
import { createResultSpeech } from "../../src/ui/result-speech";

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const synth = Object.assign(new EventTarget(), {
    getVoices: vi.fn(() => [{ lang: "ja-JP", localService: true }]),
    speak: vi.fn(),
    cancel: vi.fn(),
  });
  vi.stubGlobal("window", { speechSynthesis: synth });
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(readonly text: string) {}
    },
  );
  const button = Object.assign(new EventTarget(), {
    hidden: true,
    dataset: {},
    setAttribute: vi.fn(),
  }) as unknown as HTMLButtonElement;
  return { synth, button, speech: createResultSpeech(button) };
}

it("speaks the displayed line at game volume and supports tap-to-repeat", () => {
  const { speech, synth, button } = setup();
  speech.show("待って！", "衝突直前", "ja", 0.45, true);
  expect(synth.speak).toHaveBeenCalledWith(
    expect.objectContaining({
      text: button.textContent,
      volume: 0.45,
      lang: "ja-JP",
    }),
  );
  speech.hide();
  speech.show("待って！", "衝突直前", "ja", 0.45, false);
  expect(synth.speak).toHaveBeenCalledTimes(1);
  button.dispatchEvent(new Event("click"));
  expect(synth.speak).toHaveBeenCalledTimes(2);
});

it("waits for a matching local voice only while the result remains active", () => {
  const { speech, synth, button } = setup();
  synth.getVoices.mockReturnValue([
    { lang: "ja", localService: false },
    { lang: "en", localService: true },
  ]);
  speech.show("あれ？", "", "ja", 1, true);
  expect(button.disabled).toBe(true);
  expect(synth.speak).not.toHaveBeenCalled();
  synth.getVoices.mockReturnValue([{ lang: "ja", localService: true }]);
  synth.dispatchEvent(new Event("voiceschanged"));
  expect(synth.speak).toHaveBeenCalledOnce();
  speech.show("あれ？", "", "ja", 0, true);
  button.dispatchEvent(new Event("click"));
  expect(synth.speak).toHaveBeenCalledOnce();
  speech.hide();
  synth.dispatchEvent(new Event("voiceschanged"));
  expect(synth.speak).toHaveBeenCalledOnce();
});

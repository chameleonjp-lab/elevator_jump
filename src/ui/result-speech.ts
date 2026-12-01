import { localVoice, speakLine } from "../audio/spoken-line";
import type { Language } from "../i18n";

export function createResultSpeech(button: HTMLButtonElement) {
  const synth = window.speechSynthesis;
  let language: Language = "ja";
  let volume = 0;
  let spoken = "";
  let voice: SpeechSynthesisVoice | undefined;
  let pending = false;

  function speak() {
    if (!voice || button.hidden || document.hidden || !volume) return;
    pending = false;
    synth.cancel();
    speakLine(spoken, voice, volume);
  }

  function refresh() {
    if (button.hidden) return;
    voice = localVoice(language);
    button.disabled = !voice || !volume;
    if (pending && !button.disabled) speak();
  }

  button.addEventListener("click", speak);
  synth?.addEventListener("voiceschanged", refresh);

  function stop() {
    pending = false;
    if (!button.hidden) synth?.cancel();
  }

  return {
    show(
      text: string,
      caption: string,
      lang: Language,
      level: number,
      autoplay: boolean,
    ) {
      spoken = text;
      button.dataset.caption = caption;
      button.setAttribute(
        "aria-label",
        [caption, text].filter(Boolean).join(" · "),
      );
      button.hidden = false;
      language = lang;
      volume = level;
      pending = autoplay && level > 0;
      refresh();
    },
    setVolume(level: number) {
      volume = level;
      if (!level) stop();
      refresh();
    },
    hide() {
      stop();
      button.hidden = true;
    },
    stop,
  };
}

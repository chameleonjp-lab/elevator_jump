import type { Language } from "../i18n";

export function createResultSpeech(button: HTMLButtonElement) {
  const synth = window.speechSynthesis;
  let language: Language = "ja";
  let volume = 0;
  let voice: SpeechSynthesisVoice | undefined;
  let pending = false;

  function speak() {
    if (!voice || button.hidden || document.hidden || !volume) return;
    pending = false;
    synth.cancel();
    const line = new SpeechSynthesisUtterance(button.textContent ?? "");
    line.voice = voice;
    line.lang = voice.lang;
    line.volume = volume;
    synth.speak(line);
  }

  function refresh() {
    if (button.hidden) return;
    const wanted = new Intl.Locale(language).maximize();
    const voices = synth?.getVoices().filter((v) => v.localService) ?? [];
    voice =
      voices.find((v) => v.lang === language) ??
      voices.find((v) => {
        try {
          const locale = new Intl.Locale(
            v.lang.replaceAll("_", "-"),
          ).maximize();
          return (
            locale.language === wanted.language &&
            locale.script === wanted.script
          );
        } catch {
          return false;
        }
      });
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
      button.textContent = text;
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
    hide() {
      stop();
      button.hidden = true;
    },
    stop,
  };
}

import type { Language } from "../i18n";

export function localVoice(lang: Language) {
  const wanted = new Intl.Locale(lang).maximize();
  const voices =
    window.speechSynthesis?.getVoices().filter((v) => v.localService) ?? [];
  return (
    voices.find((v) => v.lang === lang) ??
    voices.find((v) => {
      try {
        const locale = new Intl.Locale(v.lang.replaceAll("_", "-")).maximize();
        return (
          locale.language === wanted.language && locale.script === wanted.script
        );
      } catch {
        return false;
      }
    })
  );
}

export function speakLine(
  text: string,
  voice: SpeechSynthesisVoice,
  volume: number,
) {
  const line = new SpeechSynthesisUtterance(text);
  line.voice = voice;
  line.lang = voice.lang;
  line.volume = volume;
  window.speechSynthesis.speak(line);
}

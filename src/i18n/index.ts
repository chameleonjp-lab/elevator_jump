import ja from "./locales/ja.json";
import en from "./locales/en.json";
import es from "./locales/es.json";
import ptBR from "./locales/pt-BR.json";
import zhHans from "./locales/zh-Hans.json";
import fr from "./locales/fr.json";
import de from "./locales/de.json";
import ko from "./locales/ko.json";
import ru from "./locales/ru.json";
import it from "./locales/it.json";
import zhHant from "./locales/zh-Hant.json";
import id from "./locales/id.json";
import tr from "./locales/tr.json";
import vi from "./locales/vi.json";
import th from "./locales/th.json";

export const locales = [
  { code: "ja", name: "日本語" },
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "pt-BR", name: "Português (Brasil)" },
  { code: "zh-Hans", name: "简体中文" },
  { code: "fr", name: "Français" },
  { code: "de", name: "Deutsch" },
  { code: "ko", name: "한국어" },
  { code: "ru", name: "Русский" },
  { code: "it", name: "Italiano" },
  { code: "zh-Hant", name: "繁體中文" },
  { code: "id", name: "Bahasa Indonesia" },
  { code: "tr", name: "Türkçe" },
  { code: "vi", name: "Tiếng Việt" },
  { code: "th", name: "ไทย" },
] as const;

export type Language = (typeof locales)[number]["code"];
export type TranslationKey = keyof typeof ja;

const translations: Record<Language, Record<TranslationKey, string>> = {
  ja,
  en,
  es,
  "pt-BR": ptBR,
  "zh-Hans": zhHans,
  fr,
  de,
  ko,
  ru,
  it,
  "zh-Hant": zhHant,
  id,
  tr,
  vi,
  th,
};

function matchLanguage(value: string): Language | undefined {
  if (Object.hasOwn(translations, value)) return value as Language;

  let locale: Intl.Locale;
  try {
    locale = new Intl.Locale(value.trim().replaceAll("_", "-"));
  } catch {
    return undefined;
  }

  if (locale.language === "zh") {
    if (locale.script) return locale.script === "Hant" ? "zh-Hant" : "zh-Hans";
    return ["TW", "HK", "MO"].includes(locale.region ?? "")
      ? "zh-Hant"
      : "zh-Hans";
  }
  if (locale.language === "pt") return "pt-BR";
  return locales.find(({ code }) => code === locale.language)?.code;
}

export function chooseLanguage(
  saved: string | null,
  preferred: readonly string[],
): Language {
  for (const language of [saved, ...preferred]) {
    const match = language && matchLanguage(language);
    if (match) return match;
  }
  return "ja";
}

export function translate(lang: string, key: string): string {
  const dictionary = translations[matchLanguage(lang) ?? "ja"];
  return Object.hasOwn(dictionary, key)
    ? dictionary[key as TranslationKey]
    : key;
}

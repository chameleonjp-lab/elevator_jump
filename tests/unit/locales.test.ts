import { describe, expect, it } from "vitest";
import { chooseLanguage, locales, translate } from "../../src/i18n";
import japanese from "../../src/i18n/locales/ja.json";

const dictionaries = import.meta.glob("../../src/i18n/locales/*.json", {
  eager: true,
  import: "default",
}) as Record<string, Record<string, string>>;

describe("language selection", () => {
  it("offers all fifteen supported languages in the requested order", () => {
    expect(locales.map(({ code }) => code)).toEqual([
      "ja",
      "en",
      "es",
      "pt-BR",
      "zh-Hans",
      "fr",
      "de",
      "ko",
      "ru",
      "it",
      "zh-Hant",
      "id",
      "tr",
      "vi",
      "th",
    ]);
  });

  it("uses a saved language before browser preferences", () => {
    expect(chooseLanguage("ja", ["en-US"])).toBe("ja");
    expect(chooseLanguage("zh-Hant", ["zh-CN"])).toBe("zh-Hant");
    expect(chooseLanguage("unsupported", ["fr-CA"])).toBe("fr");
  });

  it.each([
    ["es-MX", "es"],
    ["pt-PT", "pt-BR"],
    ["zh", "zh-Hans"],
    ["zh-CN", "zh-Hans"],
    ["zh-SG", "zh-Hans"],
    ["zh-TW", "zh-Hant"],
    ["zh-HK", "zh-Hant"],
    ["zh-MO", "zh-Hant"],
    ["zh-Hans-TW", "zh-Hans"],
    ["zh-Hant-CN", "zh-Hant"],
    ["PT_br", "pt-BR"],
    ["id-ID", "id"],
  ])("matches %s to %s", (browserLanguage, expected) => {
    expect(chooseLanguage(null, ["ar-EG", browserLanguage, "en-US"])).toBe(
      expected,
    );
  });

  it("falls back to Japanese for unavailable or malformed languages", () => {
    expect(chooseLanguage(null, [])).toBe("ja");
    expect(chooseLanguage("bad tag!", ["ar-EG", "nl"])).toBe("ja");
  });
});

describe("translations", () => {
  it.each(locales)("provides every Japanese key in $code", ({ code }) => {
    const dictionary = dictionaries[`../../src/i18n/locales/${code}.json`];
    expect(Object.keys(dictionary).sort()).toEqual(
      Object.keys(japanese).sort(),
    );
    for (const [key, value] of Object.entries(dictionary)) {
      expect(value.trim(), key).not.toBe("");
      expect(translate(code, key)).toBe(value);
    }
  });

  it("uses Japanese for an unavailable language and preserves unknown keys", () => {
    expect(translate("unknown", "title")).toBe("エレベータージャンプ");
    expect(translate("en-US", "title")).toBe("Elevator Jump");
    expect(translate("en", "constructor")).toBe("constructor");
  });
});

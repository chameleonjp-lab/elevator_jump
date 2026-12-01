// Rebuild the GitHub-readable translations from the same text the game displays.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const root = new URL("../../", import.meta.url);
const languages = {
  en: "英語",
  es: "スペイン語",
  "pt-BR": "ポルトガル語（ブラジル）",
  "zh-Hans": "簡体字中国語",
  fr: "フランス語",
  de: "ドイツ語",
  ko: "韓国語",
  ru: "ロシア語",
  it: "イタリア語",
  "zh-Hant": "繁体字中国語",
  id: "インドネシア語",
  tr: "トルコ語",
  vi: "ベトナム語",
  th: "タイ語",
};
const groups = {
  opening: "落下開始",
  alarm: "驚き",
  uneasy: "不安",
  focus: "集中",
  aside: "冗談・ひとり言",
  unhurt: "無傷",
  mild: "軽傷",
  moderate: "中等傷",
  severe: "重傷",
  critical: "瀕死",
  roof: "天井を抜けて生還",
  allClear: "全9回を突破",
  noJump: "跳べずに失敗",
  early: "早く跳んで失敗",
  returnFall: "天井を抜けて再落下",
  weak: "脚力不足",
  strong: "脚力が強すぎた",
  impact: "そのほかの衝突",
};
const sections = [
  ["fall", "落下開始", ["opening"]],
  ["fall", "落下中", ["alarm", "uneasy", "focus", "aside"]],
  ["dialogue", "着地結果"],
];
const load = (family, lang) =>
  JSON.parse(
    readFileSync(new URL(`src/i18n/${family}/${lang}.json`, root), "utf8"),
  );
const clean = (text) => text.replaceAll("¦", "").replaceAll("|", "\\|");
mkdirSync(new URL("docs/dialogue/", root), { recursive: true });
for (const [lang, name] of Object.entries(languages)) {
  const page = [
    `# 日本語・${name}の対訳`,
    "",
    "[他の言語と吹き出しの形](README.md)",
    "",
  ];
  for (const [family, title, selection] of sections) {
    const ja = load(family, "ja"),
      other = load(family, lang);
    const keys = selection ?? Object.keys(ja);
    const count = keys.reduce((sum, group) => sum + ja[group].length, 0);
    page.push(`## ${title}の${count}種類`, "");
    let n = 0;
    for (const group of keys) {
      const lines = ja[group];
      if (lines.length !== other[group].length) throw Error(`${lang}/${group}`);
      page.push(
        ...(keys.length > 1 ? [`### ${groups[group]}`, ""] : []),
        `| 番号 | 日本語 | ${name} |`,
        "|---:|---|---|",
      );
      lines.forEach((line, i) =>
        page.push(`| ${++n} | ${clean(line)} | ${clean(other[group][i])} |`),
      );
      page.push("");
    }
  }
  writeFileSync(new URL(`docs/dialogue/${lang}.md`, root), page.join("\n"));
}

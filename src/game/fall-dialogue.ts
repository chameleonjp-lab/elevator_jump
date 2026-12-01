import type { Language } from "../i18n";

export const fallMoods = ["alarm", "uneasy", "focus", "aside"] as const;
export type FallMood = (typeof fallMoods)[number];
export type FallCatalog = Record<FallMood, string[]>;
const catalogs = import.meta.glob<FallCatalog>("../i18n/fall/*.json", {
  import: "default",
});

export function loadFallCatalog(lang: Language) {
  return catalogs[`../i18n/fall/${lang}.json`]();
}

// Shuffle all 200 together. The first line of a fresh deck cannot repeat the last one.
export function createFallPicker() {
  let deck: number[] = [];
  let last = -1;
  return () => {
    if (!deck.length) {
      deck = Array.from({ length: 200 }, (_, i) => i);
      for (let end = deck.length - 1; end > 0; end--) {
        const other = Math.floor(Math.random() * (end + 1));
        [deck[end], deck[other]] = [deck[other], deck[end]];
      }
      if (deck.at(-1) === last) [deck[0], deck[199]] = [deck[199], deck[0]];
    }
    last = deck.pop()!;
    return { mood: fallMoods[Math.floor(last / 50)], index: last % 50 };
  };
}

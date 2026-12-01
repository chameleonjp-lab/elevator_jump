import type { Language } from "../i18n";
import { HZ } from "../physics/clock";

export const fallMoods = ["alarm", "uneasy", "focus", "aside"] as const;
export type FallMood = (typeof fallMoods)[number];
export type FallCue = { tick: number; mood: FallMood | "opening"; index: number };
export type FallCatalog = Record<FallCue["mood"], string[]>;
const catalogs = import.meta.glob<FallCatalog>("../i18n/fall/*.json", {
  import: "default",
});

export function loadFallCatalog(lang: Language) {
  return catalogs[`../i18n/fall/${lang}.json`]();
}

function shuffledDraw(size: number) {
  let deck: number[] = [];
  let last = -1;
  return () => {
    if (!deck.length) {
      deck = Array.from({ length: size }, (_, i) => i);
      for (let end = size - 1; end > 0; end--) {
        const other = Math.floor(Math.random() * (end + 1));
        [deck[end], deck[other]] = [deck[other], deck[end]];
      }
      if (deck[size - 1] === last) [deck[0], deck[size - 1]] = [last, deck[0]];
    }
    last = deck.pop()!;
    return last;
  };
}

export function createFallPicker() {
  const perMood = 60;
  const opening = shuffledDraw(40);
  const remark = shuffledDraw(perMood * fallMoods.length);
  return (stopTick: number): FallCue[] => {
    const cues: FallCue[] = [{ tick: 0, mood: "opening", index: opening() }];
    for (let tick = 3 * HZ; tick < stopTick; tick += 3 * HZ) {
      const id = remark();
      cues.push({ tick, mood: fallMoods[Math.floor(id / perMood)], index: id % perMood });
    }
    return cues;
  };
}

import type { Language } from "../i18n";
import type japanese from "../i18n/dialogue/ja.json";
import { totalSeverity } from "../physics/contacts";
import type { RecordRow } from "./types";

type Lines = typeof japanese;
export type DialogueGroup = keyof Lines;
const catalogs = import.meta.glob<Lines>("../i18n/dialogue/*.json", {
  eager: true,
  import: "default",
});

export function dialogueGroup(
  row: RecordRow,
  allClear: boolean,
): DialogueGroup {
  const { outcome, timingHint, forceHint } = row;
  if (outcome.alive) {
    const condition = totalSeverity(outcome.injuryAfter);
    if (condition === 4) return "critical";
    if (condition === 3) return "severe";
    if (allClear) return "allClear";
    if (outcome.escapedRoof) return "roof";
    return (["unhurt", "mild", "moderate"] as const)[condition];
  }

  if (outcome.jumpTick === null) return "noJump";
  if (timingHint === "early" || timingHint === "slightlyEarly") {
    return outcome.escapedRoof && outcome.cause === "return" ? "returnFall" : "early";
  }

  if (forceHint.startsWith("increase")) return "weak";
  if (forceHint.startsWith("decrease")) return "strong";
  return outcome.escapedRoof && outcome.cause === "return" ? "returnFall" : "impact";
}

export function createDialoguePicker() {
  const decks = new Map<DialogueGroup, { remaining: number[]; last: number }>();
  return (group: DialogueGroup, lang: Language): string => {
    const lines = catalogs[`../i18n/dialogue/${lang}.json`][group];
    const deck = decks.get(group) ?? { remaining: [], last: -1 };
    if (!deck.remaining.length) {
      deck.remaining = lines.map((_, i) => i);
      // Put the previous line last so the first draw of a new cycle can exclude it.
      if (deck.last >= 0) {
        deck.remaining[deck.last] = lines.length - 1;
        deck.remaining[lines.length - 1] = deck.last;
      }
      decks.set(group, deck);
    }
    const firstAfterRefill =
      deck.last >= 0 && deck.remaining.length === lines.length;
    const choices = deck.remaining.length - (firstAfterRefill ? 1 : 0);
    const index = Math.floor(Math.random() * choices);
    [deck.last] = deck.remaining.splice(index, 1);
    return lines[deck.last];
  };
}

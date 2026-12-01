import { chooseLanguage } from "../i18n";
import { maxScore, PHYSICS, ruleset } from "../game/run";
import type { Run } from "../game/types";
const prefix = "elevator-jump:1:";
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(prefix + key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function loadSettings() {
  const saved = read<Record<string, unknown>>("settings", {});
  return {
    name: typeof saved.name === "string" ? saved.name : "",
    lang: chooseLanguage(
      typeof saved.lang === "string" ? saved.lang : null,
      navigator.languages,
    ),
    sound: saved.sound !== false,
    volume:
      typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1
        ? saved.volume
        : 0.55,
    quality: saved.quality === "low" ? ("low" as const) : ("standard" as const),
    force:
      Number.isInteger(saved.force) &&
      Number(saved.force) >= 0 &&
      Number(saved.force) <= 200000
        ? Number(saved.force)
        : 4500,
  };
}
export function recordLocal(run: Run) {
  const key =
    "best:" + ruleset(run.mode) + ":" + PHYSICS + ":" + run.mode + ":" + run.name;
  const previous = read<number>(key, 0);
  const best = Math.max(
    run.score,
    Number.isInteger(previous) && previous >= 0 && previous <= maxScore(run.mode)
      ? previous
      : 0,
  );
  if (run.mode !== "experiment") write(key, best);
  write("last:" + run.mode, {
    version: ruleset(run.mode),
    physics: PHYSICS,
    ...run,
    active: null,
  });
  return best;
}

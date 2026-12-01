import { chooseLanguage } from "../i18n";
import { maxScore, PHYSICS, RULESET } from "../game/run";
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
export function firstPracticeStatus() {
  // Older versions saved completed normal games before the tutorial existed.
  const playedNormal = read<{ mode?: string } | null>("last:normal", null)?.mode === "normal";
  return read<"available" | "used" | "declined">("firstPractice", playedNormal ? "used" : "available");
}
export function loadSettings() {
  const saved = read<Record<string, unknown>>("settings", {});
  return {
    name: typeof saved.name === "string" ? saved.name : "",
    lang: chooseLanguage(
      typeof saved.lang === "string" ? saved.lang : null,
      navigator.languages,
    ),
    tutorial: typeof saved.tutorial === "boolean" ? saved.tutorial : firstPracticeStatus() === "available",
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
export function previousBest(run: Run) {
  const key =
    "best:" + RULESET + ":" + PHYSICS + ":" + run.mode + ":" + run.name;
  const previous = read<number>(key, 0);
  return (
    Number.isInteger(previous) && previous >= 0 && previous <= maxScore(run.mode)
      ? previous
      : 0
  );
}
export function recordLocal(run: Run) {
  const key = "best:" + RULESET + ":" + PHYSICS + ":" + run.mode + ":" + run.name;
  const best = Math.max(run.score, previousBest(run));
  if (run.mode !== "experiment") write(key, best);
  write("last:" + run.mode, {
    version: RULESET,
    physics: PHYSICS,
    ...run,
    active: null,
  });
  return best;
}

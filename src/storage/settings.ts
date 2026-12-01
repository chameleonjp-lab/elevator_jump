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
    homeDance: typeof saved.homeDance === "boolean" ? saved.homeDance : undefined,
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
type RunSummary = Pick<Run, "id" | "mode" | "started" | "endReason" | "score" | "clears" | "failures"> & {
  attempts: number;
};
const sessionSummaries = new Map<string, RunSummary>();

function summarize(run: Run): RunSummary {
  const { id, mode, started, endReason, score, clears, failures } = run;
  return { id, mode, started, endReason, score, clears, failures, attempts: run.history.length };
}

export function recordHistory(run: Run) {
  if (!run.endReason) return;
  const row = summarize(run);
  sessionSummaries.set(row.id, row);
  write("game:" + row.id, row);
}

export function gameHistory() {
  const rows = new Map(sessionSummaries);
  // Previous releases retained one complete game per mode.
  for (const mode of ["normal", "hard", "experiment"]) {
    const last = read<Run | null>("last:" + mode, null);
    if (last?.id && last.endReason && Array.isArray(last.history)) rows.set(last.id, summarize(last));
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix + "game:")) continue;
      const row = read<RunSummary | null>(key.slice(prefix.length), null);
      if (row?.id && row.endReason) rows.set(row.id, row);
    }
  } catch { /* This tab can still show games finished while storage was unavailable. */ }
  return [...rows.values()].sort((a, b) => b.started - a.started);
}
export function recordLocal(run: Run) {
  const key = "best:" + RULESET + ":" + PHYSICS + ":" + run.mode + ":" + run.name;
  const best = Math.max(run.score, previousBest(run));
  if (run.mode !== "experiment") write(key, best);
  const previous = read<Run | null>("last:" + run.mode, null);
  if (previous?.id && previous.id !== run.id && Array.isArray(previous.history)) recordHistory(previous);
  recordHistory(run);
  write("last:" + run.mode, {
    version: RULESET,
    physics: PHYSICS,
    ...run,
    active: null,
  });
  return best;
}

import type { Run } from "./types";

// Resolve practice with the normal rules on a disposable copy. The official
// run keeps its seed, stage, starting condition and empty attempt history.
export function practiceRun(
  run: Run,
  guideEnabled: boolean,
  available: boolean,
) {
  return run.mode === "normal" && guideEnabled && available
    ? structuredClone(run)
    : undefined;
}

import type { RecordRow, Run } from "../game/types";
import type { T } from "../ui/template";
export function shareText(t: T, mode: string, run?: Run, attempt?: RecordRow, practice = false) {
  const lines = [t("title") + "｜" + t(mode)];
  if (attempt) {
    if (!attempt.outcome.alive) lines.push(t("failedFloor") + " " + attempt.trial.stage.floor + "F");
    lines.push(
      (practice ? t("practice") + " · " : "") + t(attempt.outcome.alive ? "survived" : "failed") + " · " + (practice ? 0 : attempt.score) + " pt");
  } else if (run) {
    const row = run.history.at(-1);
    lines.push(
      run.mode === "experiment"
        ? t("attempts") + " " + run.history.length
        : t("score") +
            " " +
            run.score +
            " · " +
            t("cleared") +
            " " +
            run.clears +
            "/9",
    );
    if (row && !row.outcome.alive) lines.push(t("failedFloor") + " " + row.trial.stage.floor + "F");
  } else lines.push(t("tagline"));
  lines.push("#エレベータージャンプ");
  const base =
    import.meta.env.VITE_PUBLIC_URL?.trim() ||
    "https://chameleonjp-lab.github.io/elevator_jump/";
  lines.push(base.replace(/\/+$/, "") + "/");
  return lines.join("\n");
}
export function imageCard(
  canvas: HTMLCanvasElement,
  title: string,
  detail: string,
) {
  const out = document.createElement("canvas");
  out.width = 1200;
  out.height = 630;
  const c = out.getContext("2d");
  if (!c) return "";
  c.fillStyle = "#111b1b";
  c.fillRect(0, 0, 1200, 630);
  if (canvas.width && canvas.height) {
    const scale = Math.max(710 / canvas.width, 630 / canvas.height);
    c.save();
    c.beginPath();
    c.rect(490, 0, 710, 630);
    c.clip();
    c.drawImage(
      canvas,
      845 - (canvas.width * scale) / 2,
      315 - (canvas.height * scale) / 2,
      canvas.width * scale,
      canvas.height * scale,
    );
    c.restore();
  }
  const grad = c.createLinearGradient(300, 0, 705, 0);
  grad.addColorStop(0, "#111b1b");
  grad.addColorStop(1, "#111b1b00");
  c.fillStyle = grad;
  c.fillRect(0, 0, 710, 630);
  c.fillStyle = "#daf583";
  c.fillRect(46, 66, 46, 6);
  c.font = "bold 40px sans-serif";
  c.fillText("ELEVATOR / JUMP", 46, 133);
  c.fillStyle = "white";
  c.font = "bold 54px sans-serif";
  c.fillText(title, 46, 325, 620);
  c.font = "30px sans-serif";
  c.fillStyle = "#dce8df";
  c.fillText(detail, 46, 398, 590);
  return out.toDataURL("image/png");
}

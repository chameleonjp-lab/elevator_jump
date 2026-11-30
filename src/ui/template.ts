import { PARTS, STATES } from "../game/run";
import { totalSeverity } from "../physics/session";
export const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export type T = (key: string) => string;
export function button(
  id: string,
  label: string,
  style = "secondary",
  disabled = false,
) {
  return (
    '<button type="button" id="' +
    id +
    '" class="' +
    style +
    '" ' +
    (disabled ? "disabled" : "") +
    ">" +
    esc(label) +
    "</button>"
  );
}
export function fact(label: string, value: unknown) {
  return (
    '<div class="fact"><small>' +
    esc(label) +
    "</small><strong>" +
    esc(value) +
    "</strong></div>"
  );
}
export function affectedParts(injury: number[]) {
  return PARTS.map((id, i) => ({ id, n: injury[i] ?? 0 }))
    .filter((x) => x.n > 0.001)
    .sort((a, b) => b.n - a.n);
}
export function damageView(t: T, injury: number[], alive: boolean) {
  const parts = affectedParts(injury);
  const dots = [
    [32, 9],
    [32, 18],
    [32, 26],
    [32, 34],
    [32, 42],
    [32, 38],
    [45, 25],
    [48, 35],
    [51, 43],
    [19, 25],
    [16, 35],
    [13, 43],
    [38, 52],
    [40, 64],
    [42, 75],
    [26, 52],
    [24, 64],
    [22, 75],
  ];
  const silhouette =
    '<svg viewBox="0 0 64 82" width="60" height="77" aria-hidden="true"><g fill="none" stroke="#78908c" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"><path d="M20 24L15 39 13 44 M44 24L49 39 51 44 M26 45L25 59 22 74 M38 45L39 59 42 74"/><path d="M23 24Q32 18 41 24L37 43Q32 48 27 43Z" fill="#78908c"/></g><circle cx="32" cy="10" r="7" fill="#78908c"/>' +
    dots
      .map(([x, y], i) =>
        injury[i] > 0.001
          ? '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="3" fill="#ff974e" stroke="#232d2a"/>'
          : "",
      )
      .join("") +
    "</svg>";
  return (
    '<div class="injury">' +
    silhouette +
    "<div><strong>" +
    esc(t(alive ? STATES[totalSeverity(injury)] : "dead")) +
    "</strong><p>" +
    esc(
      parts.length
        ? parts
            .slice(0, 2)
            .map((x) => t(x.id))
            .join(" · ")
        : t("none"),
    ) +
    "</p></div>" +
    (parts.length > 2
      ? button(
          "injuryDetails",
          t("injuries") + " (" + parts.length + ")",
          "ghost",
        )
      : "") +
    "</div>"
  );
}

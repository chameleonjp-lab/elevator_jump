import type { DialogueGroup } from "../game/result-dialogue";
import type { FallMood } from "../game/fall-dialogue";

// The paths include a tail below the text. Result panels mirror just the outline upward.
const outlines = {
  round:
    "M24 5 Q100 0 176 5 Q197 7 197 30 Q198 55 178 59 Q154 62 131 61 L120 75 L116 61 Q64 65 23 59 Q3 56 3 32 Q3 10 24 5 Z",
  wavering:
    "M21 7 Q35 0 54 6 Q77 0 98 5 Q117 0 140 6 Q161 0 182 7 Q198 10 195 24 Q203 35 194 44 Q198 59 177 58 Q157 66 135 60 L119 75 L117 61 Q95 67 74 60 Q51 66 33 60 Q10 64 8 48 Q-1 36 6 25 Q1 10 21 7 Z",
  burst:
    "M3 15 L24 17 L21 4 L45 10 L58 2 L76 9 L98 2 L114 9 L134 2 L145 10 L166 3 L170 12 L195 6 L188 22 L198 31 L188 40 L197 55 L174 52 L165 63 L145 56 L121 75 L120 59 L99 64 L82 58 L61 64 L48 57 L25 63 L28 52 L3 57 L11 42 L2 32 L12 24 Z",
  angular:
    "M17 4 L178 4 L197 17 L194 48 L181 59 L138 59 L121 75 L117 59 L17 59 L3 46 L5 18 Z",
  whisper:
    "M29 7 Q99 1 170 7 Q195 9 195 32 Q196 55 172 58 Q147 62 130 60 L119 71 L116 60 Q69 64 29 58 Q5 55 5 32 Q5 12 29 7 Z",
} as const;
export type Shape = keyof typeof outlines;
export const resultShapes: Record<DialogueGroup, Shape> = {
  unhurt: "round",
  mild: "wavering",
  moderate: "wavering",
  severe: "whisper",
  critical: "whisper",
  roof: "round",
  allClear: "angular",
  noJump: "burst",
  early: "burst",
  returnFall: "burst",
  weak: "angular",
  strong: "burst",
  impact: "burst",
};
export const fallShapes: Record<FallMood, Shape> = {
  alarm: "burst",
  uneasy: "wavering",
  focus: "angular",
  aside: "round",
};

export function spokenText(line: string) {
  return line.replaceAll("¦", "");
}

export function speechPhrases(line: string) {
  // Keep closing punctuation, French punctuation spaces, and opening ellipses with their words.
  return line
    .split(
      /¦|(?<=[。！？、，])(?![\s。！？、，」』…])|(?<=[.,!?:;])(?=\s+[\p{L}\p{N}¿¡“«])/u,
    )
    .filter(Boolean);
}

export function paintBalloon(target: HTMLElement, line: string, shape: Shape) {
  target.dataset.shape = shape;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 200 78");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const outline = document.createElementNS(svg.namespaceURI, "path");
  outline.setAttribute("d", outlines[shape]);
  outline.setAttribute("vector-effect", "non-scaling-stroke");
  svg.append(outline);
  const content = document.createElement("span");
  content.className = "speech-copy";
  for (const [i, phrase] of speechPhrases(line).entries()) {
    const space = phrase.match(/^\s*/u)![0];
    if (space) content.append(space);
    else if (i) content.append(document.createElement("wbr"));
    const span = document.createElement("span");
    span.className = "speech-phrase";
    span.textContent = phrase.slice(space.length);
    content.append(span);
  }
  target.replaceChildren(svg, content);
}

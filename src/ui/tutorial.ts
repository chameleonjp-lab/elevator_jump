import { button, esc, type T } from "./template";

type Box = { left: number; top: number; right: number; bottom: number };
export function spotlight(
  dialog: HTMLDialogElement,
  element: HTMLElement,
  text: string,
  t: T,
  secondBounds?: () => Box | undefined,
) {
  element.scrollIntoView({ block: "nearest", inline: "nearest" });
  dialog.classList.add("spotlight");
  dialog.setAttribute("aria-labelledby", "lessonText");
  dialog.innerHTML = `<svg class="veil" aria-hidden="true"><path fill-rule="evenodd"></path></svg>
    <section class="lesson"><p id="lessonText" role="status">${esc(text)}</p><div>${button("lessonSkip", t("skipGuide"))}${button("lessonNext", t("continueStep"), "primary")}</div></section>`;
  if (!dialog.open) dialog.showModal();
  const arrange = () => {
    const rect = element.getBoundingClientRect(),
      card = dialog.querySelector<HTMLElement>(".lesson")!;
    const second = secondBounds?.();
    const holes = [rect, ...(second ? [second] : [])].map((box) => {
      const x = Math.max(0, box.left - 4),
        y = Math.max(0, box.top - 4);
      return `M${x} ${y}H${Math.min(innerWidth, box.right + 4)}V${Math.min(innerHeight, box.bottom + 4)}H${x}Z`;
    });
    dialog
      .querySelector("path")!
      .setAttribute(
        "d",
        `M0 0H${innerWidth}V${innerHeight}H0Z ${holes.join(" ")}`,
      );
    const below = Math.max(rect.bottom, second?.bottom ?? 0) + 12;
    card.style.top =
      Math.max(
        8,
        Math.min(
          innerHeight - card.offsetHeight - 8,
          below + card.offsetHeight <= innerHeight
            ? below
            : rect.top - card.offsetHeight - 12,
        ),
      ) + "px";
    card.style.left =
      Math.max(
        8,
        Math.min(
          innerWidth - card.offsetWidth - 8,
          rect.left + (rect.width - card.offsetWidth) / 2,
        ),
      ) + "px";
  };
  arrange();
  dialog
    .querySelector<HTMLButtonElement>("#lessonNext")!
    .focus({ preventScroll: true });
  return arrange;
}

const pictures = [
  '<path d="M18 34H102" stroke-width="5"/><path d="M51 34H72" stroke="#d9eb99" stroke-width="6"/><circle cx="57" cy="34" r="8" fill="#fff"/>',
  '<rect x="24" y="12" width="72" height="40" rx="4"/><text x="60" y="40" text-anchor="middle" fill="#d9eb99" stroke="none" font-size="22">09 F</text>',
  '<rect x="21" y="20" width="78" height="30" rx="13" fill="#ff87c4"/><path d="M60 40V28m-6 6 6-6 6 6" stroke="#22162a"/>',
  '<path d="M17 22H105M17 43H105" stroke-width="4"/><circle cx="42" cy="22" r="6" fill="#fff"/><circle cx="70" cy="43" r="6" fill="#d9eb99"/>',
];
export function ruleCards(t: T) {
  const cards = [
    ["cardForce", "forceHelp"],
    ["cardFloor", "floorTip"],
    ["cardJump", "pinkGuide"],
    ["cardAdvice", "adviceTip"],
  ];
  return `<div class="rule-carousel">${cards.map(([title, body], i) => `<article><svg viewBox="0 0 120 64" aria-hidden="true" fill="none" stroke="#8da69d" stroke-width="2">${pictures[i]}</svg><h3>${i + 1} · ${esc(t(title))}</h3><p>${esc(t(body))}</p></article>`).join("")}</div>
    <nav class="card-nav"><button id="cardPrev" aria-label="${esc(t("back"))}">◀</button><output id="cardPage">1 / 4</output><button id="cardNext" aria-label="${esc(t("continueStep"))}">▶</button></nav>`;
}

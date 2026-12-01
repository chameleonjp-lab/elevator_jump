import { MIN_FLOOR } from "../game/run";
import type { Experiment } from "../game/types";
import { button, esc, type T } from "./template";

const fields = {
  expFloor: "entryFloor",
  expCount: "occupants",
  initial: "initial",
  carry: "carry",
} as const;
type Field = keyof typeof fields;

function choices(field: Field, t: T): string[] {
  switch (field) {
    case "expFloor":
      return Array.from({ length: 301 - MIN_FLOOR }, (_, i) => (i + MIN_FLOOR) + " F");
    case "expCount": return ["1", "2", "3"];
    case "initial": return ["healthy", "mild", "moderate"].map(t);
    case "carry": return ["off", "on"].map(t);
  }
}

export function experimentFields(e: Experiment, t: T) {
  const values = { expFloor: e.floor, expCount: e.count, initial: e.initial, carry: Number(e.carry) };
  return '<div class="experiment-form">' + (Object.keys(fields) as Field[]).map(field => {
    const offset = field === "expFloor" ? MIN_FLOOR : field === "expCount" ? 1 : 0;
    const value = values[field];
    return '<div><label id="' + field + '-label" for="' + field + '">' + esc(t(fields[field])) +
      '</label><button type="button" class="condition-choice" aria-haspopup="dialog" aria-labelledby="' +
      field + '-label ' + field + '" id="' + field + '" value="' + value + '" data-offset="' + offset +
      '">' + esc(choices(field, t)[value - offset]) + '</button></div>';
  }).join("") + '<p class="error" id="expError" role="alert"></p></div>';
}

export function openConditionPicker(trigger: HTMLButtonElement, t: T, onSelect?: (value: number) => void) {
  const field = (trigger.dataset.condition ?? trigger.id) as Field;
  const labels = choices(field, t);
  const offset = Number(trigger.dataset.offset);
  const picker = document.createElement("dialog");
  picker.className = "condition-picker";
  picker.setAttribute("aria-labelledby", "condition-title");
  picker.innerHTML = '<div class="stack"><div class="section-title"><h2 id="condition-title">' +
    esc(t(fields[field])) + '</h2><button type="button" class="icon" aria-label="' +
    esc(t("cancel")) + '" data-cancel>×</button></div><div class="wheel-frame">' +
    '<div class="condition-wheel" role="listbox" tabindex="0" aria-labelledby="condition-title">' +
    labels.map((label, i) => '<div role="option" id="choice-' + i + '" data-index="' +
      i + '">' + esc(label) + '</div>').join("") + '</div></div>' +
    button("applyCondition", t("change"), "primary") + "</div>";
  (trigger.closest("dialog") ?? document.body).append(picker);
  picker.showModal();
  const wheel = picker.querySelector<HTMLElement>(".condition-wheel")!;
  const options = wheel.children;
  const rowHeight = options[0].getBoundingClientRect().height;
  let selected = -1;
  function sync() {
    const index = Math.max(0, Math.min(labels.length - 1, Math.round(wheel.scrollTop / rowHeight)));
    if (index !== selected) {
      options[selected]?.removeAttribute("aria-selected");
      options[index].setAttribute("aria-selected", "true");
      wheel.setAttribute("aria-activedescendant", options[index].id);
      selected = index;
    }
    return index;
  }
  function commit(index: number) {
    trigger.value = String(index + offset);
    if (!onSelect) trigger.textContent = labels[index];
    picker.close();
    onSelect?.(index + offset);
  }
  wheel.scrollTop = (Number(trigger.value) - offset) * rowHeight;
  sync();
  wheel.focus({ preventScroll: true });
  wheel.onscroll = sync;
  wheel.onclick = event => {
    const row = (event.target as Element).closest<HTMLElement>('[role="option"]');
    if (row) commit(Number(row.dataset.index));
  };
  wheel.onkeydown = event => {
    const index = sync();
    switch (event.key) {
      case "ArrowUp": wheel.scrollTop = (index - 1) * rowHeight; break;
      case "ArrowDown": wheel.scrollTop = (index + 1) * rowHeight; break;
      case "Home": wheel.scrollTop = 0; break;
      case "End": wheel.scrollTop = wheel.scrollHeight; break;
      case "Enter": case " ": commit(index); break;
      default: return;
    }
    event.preventDefault();
    sync();
  };
  picker.querySelector<HTMLButtonElement>("#applyCondition")!.onclick = () => commit(sync());
  picker.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick = () => picker.close();
  picker.onclose = () => { picker.remove(); document.getElementById(trigger.id)?.focus({ preventScroll: true }); };
}

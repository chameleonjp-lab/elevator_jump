import "./ui/styles.css";
import { createScene } from "./render/scene";
import {
  createSimulation,
  effectiveRatio,
  getReference,
  totalSeverity,
} from "./physics/session";
import {
  createRun,
  beginAttempt,
  applyOutcome,
  changeExperiment,
  DEFAULT_EXPERIMENT,
  randomSeed,
  retire,
  scoreTitle,
  STATES,
  validExperiment,
} from "./game/run";
import type { Run, Mode, Experiment, Stage, RecordRow } from "./game/types";
import { GameAudio } from "./audio/events";
import { Recording, type Simulation, type Frame } from "./replay/record";
import { locales, chooseLanguage, translate } from "./i18n";
import { loadSettings, write, recordLocal } from "./storage/settings";
import {
  recordRunStart,
  submitRunResult,
  fetchTop30,
  detailUrl,
  retryPending,
} from "./integration/lab";
import { imageCard, shareText } from "./integration/share";
import { button, esc, fact, damageView } from "./ui/template";

type Screen = "home" | "prepare" | "live" | "attempt" | "summary" | "replay";
const app = document.querySelector<HTMLElement>("#app")!,
  stageElement = document.querySelector<HTMLElement>("#stage")!,
  ui = document.querySelector<HTMLElement>("#ui")!,
  canvas = document.querySelector<HTMLCanvasElement>("#view")!,
  modal = document.querySelector<HTMLDialogElement>("#modal")!;
const settings = loadSettings(),
  audio = new GameAudio();
const t = (key: string) => translate(settings.lang, key);
const btn = (id: string, key: string, style?: string, disabled = false) =>
  button(id, t(key), style, disabled);
let screen: Screen = "home",
  mode: Mode = "normal",
  experiment = { ...DEFAULT_EXPERIMENT },
  run: Run | undefined;
let scene: Awaited<ReturnType<typeof createScene>> | null = null,
  loadError = false,
  busy = false;
let simulation: Simulation | null = null,
  recording = new Recording(),
  shown: Frame,
  camera = 0,
  paused = false,
  skipping = false;
let lastTime = 0,
  debt = 0,
  replayTick = 0,
  replaySpeed = 1,
  replayPlaying = false,
  best = 0,
  receipt = "",
  activePointer: number | null = null;
const get = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E | null;
const input = (id: string) => get<HTMLInputElement>(id)!;
const save = () => {
  write("settings", settings);
  audio.enabled = settings.sound;
  audio.volume = settings.volume;
};
audio.enabled = settings.sound;
audio.volume = settings.volume;
function preview(s?: Stage, injury = Array<number>(18).fill(0)): Frame {
  const f = s?.floor ?? 30,
    sim = createSimulation({
      floor: f,
      injury,
      forceN: 0,
      passengers: s?.passengers ?? [],
    });
  const frame = sim.frame();
  sim.dispose();
  return frame;
}
shown = preview();
function draw() {
  if (scene) scene.draw(shown, settings.quality, camera);
}
function close() {
  if (modal.open) modal.close();
  modal.innerHTML = "";
}
function dialog(title: string, content: string) {
  if (modal.open) modal.close();
  modal.innerHTML =
    '<div class="stack"><div class="section-title"><h2>' +
    esc(title) +
    "</h2>" +
    button("dismiss", "×", "icon") +
    "</div>" +
    content +
    "</div>";
  get("dismiss")!.setAttribute("aria-label", t("close"));
  modal.showModal();
}
function navigate(next: Screen) {
  close();
  screen = next;
  activePointer = null;
  window.scrollTo(0, 0);
  app.className =
    next === "live" ? "gameplay" : next === "replay" ? "playback" : "";
  render();
  requestAnimationFrame(draw);
}
function currentStage() {
  return run!.stages[run!.stageIndex];
}
function currentRow() {
  return run?.history.at(-1);
}
function options(keys: string[], selected: string) {
  return keys
    .map(
      (k) =>
        '<option value="' +
        k +
        '" ' +
        (k === selected ? "selected" : "") +
        ">" +
        esc(t(k)) +
        "</option>",
    )
    .join("");
}
function experimentFields(e: Experiment) {
  const num = (
    id: string,
    key: string,
    val: number,
    min: number,
    max: number,
  ) =>
    "<label>" +
    esc(t(key)) +
    " (" +
    min +
    "–" +
    max +
    ')<input type="number" inputmode="numeric" id="' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="1" value="' +
    val +
    '"></label>';
  return (
    '<div class="stack"><div class="grid2">' +
    num("expFloor", "entryFloor", e.floor, 2, 300) +
    num("expCount", "occupants", e.count, 1, 3) +
    num("expLimit", "attempts", e.limit ?? 3, 1, 99) +
    '<label class="inline"><input id="unlimited" type="checkbox" ' +
    (e.limit === null ? "checked" : "") +
    ">" +
    esc(t("unlimited")) +
    "</label></div><label>" +
    esc(t("initial")) +
    '<select id="initial">' +
    ["healthy", "mild", "moderate"]
      .map(
        (k, i) =>
          '<option value="' +
          i +
          '" ' +
          (i === e.initial ? "selected" : "") +
          ">" +
          t(k) +
          "</option>",
      )
      .join("") +
    '</select></label><label class="inline"><input id="carry" type="checkbox" ' +
    (e.carry ? "checked" : "") +
    ">" +
    esc(t("carry")) +
    "</label>" +
    num("seed", "seed", e.seed, 0, 4294967295) +
    '<p class="error" id="expError" role="alert"></p></div>'
  );
}
function readExperiment(): Experiment | null {
  const e = {
    floor: input("expFloor").valueAsNumber,
    count: input("expCount").valueAsNumber,
    limit: input("unlimited").checked ? null : input("expLimit").valueAsNumber,
    carry: input("carry").checked,
    initial: Number(input("initial").value),
    seed: input("seed").valueAsNumber,
  };
  if (!validExperiment(e)) {
    get("expError")!.textContent = t("invalid");
    return null;
  }
  return e;
}
function showExperiment() {
  const e = screen === "home" ? experiment : run!.experiment;
  dialog(
    t("experimentSettings"),
    experimentFields(e) + btn("saveExperiment", "change", "primary"),
  );
  input("expLimit").disabled = e.limit === null;
}
function showSettings() {
  dialog(
    t("settings"),
    '<label class="inline"><input type="checkbox" id="sound" ' +
      (settings.sound ? "checked" : "") +
      ">" +
      t("sound") +
      "</label><label>" +
      t("volume") +
      '<input type="range" id="volume" min="0" max="100" value="' +
      Math.round(settings.volume * 100) +
      '"></label><label>' +
      t("quality") +
      '<select id="quality">' +
      options(["low", "standard"], settings.quality) +
      "</select></label>",
  );
}
function rankPanel(mode: "hard" | "normal", full: boolean) {
  const url = detailUrl(mode);
  if (full && url) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  if (full)
    dialog(
      t("ranking"),
      '<div id="rankList" aria-live="polite">' + esc(t("loading")) + "</div>",
    );
  const target = get("rankList");
  if (!target) return;
  void fetchTop30(mode)
    .then((value) => {
      if (!target.isConnected) return;
      target.innerHTML =
        value.status === "accepted"
          ? value.entries.length
            ? value.entries
                .map(
                  (row) =>
                    '<div class="rankrow"><b>#' +
                    row.rank +
                    "</b><span>" +
                    esc(row.name) +
                    "</span><strong>" +
                    row.score +
                    "</strong></div>",
                )
                .join("")
            : esc(t("empty"))
          : esc(
              t(
                value.status === "unavailable"
                  ? "unavailable"
                  : value.status === "pending_retry"
                    ? "pending"
                    : "rejected",
              ),
            );
    })
    .catch(() => {
      if (target.isConnected) target.textContent = t("pending");
    });
}
function render() {
  document.documentElement.lang = settings.lang;
  document.title = t("title");
  stageElement
    .querySelectorAll(".language,.telemetry")
    .forEach((el) => el.remove());
  const flight = screen === "live" || screen === "replay";
  if (!flight) {
    stageElement.insertAdjacentHTML(
      "beforeend",
      '<div class="telemetry" aria-hidden="true">▾ ' +
        String(shown.floor).padStart(2, "0") +
        " F</div>",
    );
  }
  if (screen === "home") {
    stageElement.insertAdjacentHTML(
      "beforeend",
      button("language", "◎  language", "language"),
    );
    ui.innerHTML =
      '<section class="sheet home"><header class="hero-title"><h1>' +
      esc(t("title")) +
      '</h1><p class="sub">' +
      esc(t("tagline")) +
      '</p></header><div class="field"><div class="modes" aria-label="' +
      esc(t("mode")) +
      '">' +
      (["normal", "hard", "experiment"] as const)
        .map(
          (m) =>
            '<button class="mode-choice" data-mode="' +
            m +
            '" aria-pressed="' +
            (mode === m) +
            '">' +
            esc(t(m)) +
            "</button>",
        )
        .join("") +
      '</div><p class="note mode-note">' +
      t(mode + "Note") +
      "</p></div>" +
      (mode === "experiment"
        ? btn("editExperiment", "experimentSettings")
        : '<label><input id="name" autocomplete="off" maxlength="40" aria-label="' +
          esc(t("name")) +
          '" placeholder="' +
          esc(t("optionalName")) +
          '" value="' +
          esc(settings.name) +
          '"></label><p class="note">' +
          t(
            detailUrl(mode === "hard" ? "hard" : "normal")
              ? "publicNote"
              : "localOnly",
          ) +
          "</p>") +
      btn(
        "start",
        loadError ? "reload" : scene ? "start" : "loading",
        "primary",
        !scene && !loadError,
      ) +
      (loadError ? '<p role="alert">' + t("renderError") + "</p>" : "") +
      '<div class="actions">' +
      btn("share", "share", "share") +
      btn("settings", "settings", "ghost") +
      (mode === "experiment" ? "" : btn("ranking", "ranking", "ghost")) +
      "</div>" +
      '<details class="rules"><summary>' +
      t("guide") +
      "</summary><p>" +
      t("instructions") +
      '</p><p class="note">' +
      t("fiction") +
      "</p></details></section>";
    return;
  }
  if (!run) return;
  const r = run,
    stage = currentStage(),
    row = currentRow();
  if (screen === "prepare") {
    const high =
      r.mode === "experiment"
        ? t("experiment") + " · " + t("attempt") + " " + (r.history.length + 1)
        : t("stage") + " " + (r.stageIndex + 1) + " / 9";
    ui.innerHTML =
      '<section class="sheet"><div class="section-title"><h1>' +
      esc(high) +
      "</h1>" +
      btn("retire", "retire", "ghost") +
      '</div><div class="stats">' +
      fact(t("entryFloor"), stage.floor + " F") +
      fact(t("occupants"), stage.passengers.length + 1) +
      fact(
        r.mode === "experiment" ? t("attempts") : t("chances"),
        r.mode === "experiment" ? (r.experiment.limit ?? "∞") : 3 - r.failures,
      ) +
      "</div>" +
      '<div class="row"><span class="note">' +
      t("body") +
      "</span><strong>" +
      t(STATES[totalSeverity(r.entry)]) +
      "</strong></div>" +
      (stage.passengers.length
        ? '<p class="note">' +
          stage.passengers
            .map(
              (p, i) =>
                t("passenger") +
                " " +
                (i + 1) +
                " · " +
                Math.round(p.heightM * 100) +
                " cm / " +
                p.massKg +
                " kg",
            )
            .join("　") +
          "</p>"
        : "") +
      "<label>" +
      t("force") +
      '<span class="force-row"><input id="force" type="number" inputmode="numeric" min="0" max="200000" step="1" value="' +
      settings.force +
      '"><b>N</b></span></label>' +
      '<input id="forceRange" aria-label="' +
      esc(t("force")) +
      '" type="range" min="0" max="200000" step="100" value="' +
      settings.force +
      '"><div class="delta">' +
      [-5000, -100, 100, 5000]
        .map(
          (n) =>
            '<button data-delta="' +
            n +
            '">' +
            (n > 0 ? "+" : "−") +
            Math.abs(n) +
            "</button>",
        )
        .join("") +
      '</div><p class="note" id="effective"></p><p class="error" id="forceError"></p>' +
      btn("drop", "drop", "primary", !scene) +
      (r.mode === "experiment"
        ? '<p class="note">' +
          t(
            getReference(stage.floor, r.entry).survivalReachable
              ? "candidate"
              : "noCandidate",
          ) +
          "</p>" +
          btn("editExperiment", "experimentSettings")
        : "") +
      "</section>";
    updateEffective();
    return;
  }
  if (screen === "live") {
    ui.innerHTML =
      '<div class="hud-top"><div class="floor-display"><small>' +
      t("floor") +
      '</small><strong id="floor">' +
      shown.floor +
      ' F</strong><span class="floor-track" aria-hidden="true"><i id="floorBand"></i></span></div>' +
      btn("pause", "pause", "ghost") +
      '</div><div class="hud-bottom"><span class="hud-hint" id="phase">' +
      t("inFlight") +
      "</span>" +
      btn("jump", "jump", "primary") +
      btn("skip", "skip", "primary") +
      "</div>";
    updateHud();
    return;
  }
  if (screen === "replay") {
    const last = recording.frames.at(-1)?.tick ?? 0;
    ui.innerHTML =
      '<div class="hud-top"><span class="floor-display">' +
      t("replay") +
      "</span>" +
      btn("back", "back") +
      '</div><div class="hud-bottom"><input id="seek" aria-label="' +
      esc(t("replay")) +
      '" type="range" min="0" max="' +
      last +
      '" value="' +
      replayTick +
      '"><div class="row">' +
      btn("replayPlay", replayPlaying ? "pause" : "play") +
      '<select id="speed" aria-label="' +
      esc(t("replay")) +
      '">' +
      [1, 0.5, 0.1]
        .map(
          (v) =>
            "<option " +
            (v === replaySpeed ? "selected" : "") +
            ' value="' +
            v +
            '">' +
            v +
            "×</option>",
        )
        .join("") +
      "</select>" +
      btn("camera", "camera") +
      btn("picture", "saveImage") +
      "</div></div>";
    return;
  }
  if (screen === "attempt" && row) {
    const { outcome: o } = row;
    const cause = o.cause === "floor" ? "floorHit" : o.cause;
    const grade = ["MISS", "BAD", "GOOD", "GREAT", "PERFECT"][
      row.timingPoints / 100
    ];
    ui.innerHTML =
      '<section class="sheet"><div class="kicker">' +
      t("attemptResult") +
      (r.mode === "experiment" ? " · " + t("reference") : "") +
      " / " +
      row.trial.stage.floor +
      ' F</div><div class="trial-title" data-alive="' +
      o.alive +
      '"><strong>' +
      t(o.alive ? "survived" : "failed") +
      "</strong><span>" +
      row.score +
      ' pt</span></div><div class="stats">' +
      fact(t("timing"), grade) +
      fact(t("newInjury"), t(o.alive ? STATES[severityFor(row)] : "dead")) +
      fact(t("force"), row.trial.forceN + " N") +
      fact(t("effective"), Math.round(row.trial.effectiveForceN) + " N") +
      "</div>" +
      damageView(t, o.injuryAfter, o.alive) +
      (o.escapedRoof ? "<strong>" + t("breach") + "</strong>" : "") +
      '<p class="note">' +
      esc(t("timing") + " · " + t(row.timingHint)) +
      "<br>" +
      esc(t("force") + " · " + t(row.forceHint)) +
      "<br>" +
      esc(t("cause") + " · " + t(cause)) +
      '</p><div class="actions">' +
      btn(
        "advance",
        r.endReason
          ? "finish"
          : r.mode === "experiment"
            ? "nextTrial"
            : o.alive
              ? "next"
              : "retry",
        "primary",
      ) +
      btn("watch", "replay") +
      btn("retire", "retire", "ghost") +
      "</div></section>";
    return;
  }
  if (screen === "summary") {
    const exp = r.mode === "experiment",
      lastRow = currentRow(),
      inj = lastRow?.outcome.injuryAfter ?? r.entry;
    ui.innerHTML =
      '<section class="sheet"><div class="kicker">' +
      esc(t(exp ? "experimentHistory" : "summary")) +
      " / " +
      esc(t(r.mode)) +
      "</div><h1>" +
      t(r.endReason ?? "retired") +
      '</h1><div class="trial-title"><strong>' +
      (exp ? r.history.length : r.score) +
      "</strong><span>" +
      esc(exp ? t("attempts") : "pt · " + t(scoreTitle(r.score))) +
      '</span></div><div class="actions">' +
      btn("again", "again", "primary") +
      btn("share", "share", "share") +
      btn("home", "home") +
      (exp ? "" : btn("ranking", "ranking")) +
      '</div><div class="stats">' +
      fact(t("cleared"), r.clears + (exp ? "" : " / 9")) +
      fact(t("failures"), r.failures) +
      (lastRow ? fact(t("entryFloor"), lastRow.trial.stage.floor + " F") : "") +
      (!exp && lastRow
        ? fact(
            t("stage"),
            lastRow.trial.stage.index +
              1 +
              "/9 · " +
              lastRow.trial.stage.base +
              " F",
          )
        : "") +
      (exp ? "" : fact(t("best"), best + " pt")) +
      "</div>" +
      (exp
        ? ""
        : '<div class="note">' +
          esc(t("deduction")) +
          " · −" +
          r.failures * 500 +
          " pt</div>") +
      damageView(t, inj, lastRow?.outcome.alive ?? true) +
      (r.clears === 9 &&
      !exp &&
      !r.failures &&
      r.history.every((x) => x.outcome.newDamage === 0)
        ? "<strong>" + t("unscathed") + "</strong>"
        : "") +
      '<details class="rules"><summary>' +
      t("history") +
      " (" +
      r.history.length +
      ')</summary><ol class="history">' +
      r.history.map((row, index) => {
        const trial=row.trial;
        const condition=trial.experiment;
        const headline="#"+(index+1)+" · "+trial.stage.floor+"F · "+t(row.outcome.alive?"survived":"failed");
        const facts=[t("force")+" "+trial.forceN+" N", t("effective")+" "+Math.round(trial.effectiveForceN)+" N"];
        if(condition)facts.push(t("occupants")+" "+condition.count,t("initial")+" "+t(["healthy","mild","moderate"][condition.initial]),t("carry")+" "+t(condition.carry?"on":"off"),t("attempts")+" "+(condition.limit??t("unlimited")),t("seed")+" "+condition.seed);
        return '<li><details class="trial-record"><summary><span>'+esc(headline)+'</span><strong>'+row.score+' pt</strong></summary><p class="note">'+facts.map(esc).join(" · ")+"</p></details></li>";
      }).join("") +
      "</ol></details>" +
      (!exp
        ? '<div class="stack"><p id="receipt" class="note">' +
          esc(receipt) +
          "</p><h3>" +
          t("top30") +
          '</h3><div id="rankList" class="note">' +
          t("loading") +
          "</div></div>"
        : "") +
      "</section>";
    if (!exp) rankPanel(r.mode === "hard" ? "hard" : "normal", false);
  }
}
function severityFor(row: RecordRow) {
  return [600, 500, 350, 200, 50].indexOf(row.injuryPoints);
}
function updateEffective() {
  const field = get<HTMLInputElement>("force");
  if (!field || !run) return;
  const n = field.valueAsNumber;
  get("effective")!.textContent =
    t("effective") +
    " · " +
    (Number.isFinite(n)
      ? Math.round(n * effectiveRatio(run.entry)).toLocaleString(settings.lang)
      : "—") +
    " N";
}
function start() {
  if (loadError) {
    void load();
    return;
  }
  if (!scene || busy) return;
  audio.unlock();
  audio.play("start");
  run = createRun(mode, settings.name, randomSeed(), experiment);
  receipt = "";
  void recordRunStart(run).catch(() => {});
  prepare();
}
function prepare() {
  simulation?.dispose();
  simulation = null;
  recording = new Recording();
  camera = 0;
  shown = preview(currentStage(), run!.entry);
  navigate("prepare");
}
function drop() {
  if (!run || run.active || screen !== "prepare" || !scene) return;
  const force = input("force").valueAsNumber;
  if (!Number.isInteger(force) || force < 0 || force > 200000) {
    get("forceError")!.textContent = t("invalid");
    return;
  }
  settings.force = force;
  save();
  const trial = beginAttempt(run, force);
  simulation = createSimulation({
    floor: trial.stage.floor,
    passengers: trial.stage.passengers,
    forceN: force,
    injury: trial.entry,
  });
  recording = new Recording();
  recording.sample(simulation);
  shown = simulation.frame();
  debt = 0;
  lastTime = performance.now();
  paused = false;
  skipping = false;
  camera = 0;
  audio.unlock();
  audio.play("start");
  navigate("live");
}
function updateHud() {
  if (screen !== "live" || !simulation) return;
  const done = simulation.inputClosed,
    skip = get<HTMLButtonElement>("skip")!,
    jump = get<HTMLButtonElement>("jump")!;
  jump.hidden = done;
  skip.hidden = !done;
  skip.disabled = skipping;
  get("phase")!.textContent = t(
    skipping ? "computing" : done ? "resolving" : "inFlight",
  );
  get("floor")!.textContent = shown.floor + " F";
  const between = shown.cabinY / 3 - Math.max(0, shown.floor - 2);
  get("floorBand")!.style.transform =
    "scaleX(" + Math.max(0, Math.min(1, between)) + ")";
}
function jump() {
  if (
    screen !== "live" ||
    !simulation ||
    simulation.inputClosed ||
    paused ||
    skipping ||
    modal.open
  )
    return;
  if (simulation.jump() === "accepted") audio.play("jump");
  updateHud();
}
function skipToResult() {
  if (!simulation?.inputClosed || screen !== "live" || paused || modal.open) return;
  skipping = true;
  updateHud();
}
function step() {
  const sim = simulation,
    r = run,
    key = r?.active?.key;
  if (!sim || !r || !key) return;
  const terminal = sim.step();
  recording.sample(sim, Boolean(terminal));
  if (terminal) {
    shown = sim.frame();
    sim.dispose();
    simulation = null;
    if (terminal.kind === "technical_abort" || terminal.alive === null) {
      applyOutcome(r, key, { kind: "technical_abort" });
      if (r.endReason) {
        summary();
        return;
      }
      prepare();
      dialog(t("technical"), btn("dismissErr", "retry", "primary"));
      return;
    }
    applyOutcome(r, key, {
      ...terminal,
      kind: "settled",
      alive: terminal.alive,
    });
    audio.play(terminal.alive ? "survived" : "failed");
    if (r.retiring) {
      summary();
      return;
    }
    navigate("attempt");
    return;
  }
  if (!skipping) {
    for (const event of sim.stepEvents)
      if (
        ["floor", "return", "ceiling", "break", "passenger", "debris"].includes(
          event,
        )
      )
        audio.play(event);
  }
}
function summary() {
  if (!run) return;
  const r = run;
  best = recordLocal(r);
  navigate("summary");
  if (r.mode !== "experiment")
    void submitRunResult(r)
      .then((res) => {
        if (r !== run || screen !== "summary") return;
        receipt =
          res.status === "ineligible"
            ? ""
            : t(res.status === "pending_retry" ? "pending" : res.status);
        const el = get("receipt");
        if (el) el.textContent = receipt;
      })
      .catch(() => {});
}
function tick(now: number) {
  if (!document.hidden && !paused) {
    const dt = lastTime ? Math.max(0, (now - lastTime) / 1000) : 0;
    if (screen === "live" && simulation) {
      if (!skipping && !simulation.inputClosed && debt > 600) {
        debt = 0;
        pauseGame();
      } else {
        if (!skipping) debt += dt * 120;
        // Once the jump is closed, catch up after an expensive three-rider draw.
        // Continue the same fixed steps while budgeting time for the next frame.
        const catchingUp = skipping || simulation.inputClosed;
        const count = skipping ? 480 : Math.min(catchingUp ? 120 : 24, Math.floor(debt));
        const until = performance.now() + 8;
        for (let i = 0; i < count && simulation; i++) {
          if (i && catchingUp && performance.now() > until) break;
          if (!skipping) debt--;
          step();
        }
        if (simulation) {
          shown = simulation.frame();
          updateHud();
          draw();
        }
      }
    } else if (screen === "replay" && replayPlaying) {
      const end = recording.frames.at(-1)?.tick ?? 0;
      const from = replayTick;
      replayTick = Math.min(end, replayTick + dt * 120 * replaySpeed);
      for (const event of recording.eventsBetween(from, replayTick))
        audio.play(event);
      shown = recording.at(replayTick);
      input("seek").value = String(replayTick);
      draw();
      if (replayTick >= end) {
        replayPlaying = false;
        render();
      }
    }
  }
  lastTime = now;
  requestAnimationFrame(tick);
}
function pauseGame() {
  if (screen === "replay") {
    replayPlaying = false;
    render();
    return;
  }
  if (screen !== "live" || paused) return;
  paused = true;
  activePointer = null;
  audio.stop();
  dialog(
    t("pause"),
    '<div class="stack">' +
      btn("resume", "resume", "primary") +
      btn("retire", "retire", "danger") +
      "</div>",
  );
}
function resume() {
  if (document.hidden) return;
  close();
  paused = false;
  lastTime = performance.now();
  audio.unlock();
}
function askRetire() {
  if (run?.endReason) {
    summary();
    return;
  }
  if (screen === "live") {
    paused = true;
    audio.stop();
    activePointer = null;
  }
  dialog(
    t("retire"),
    "<p>" +
      t("confirmRetire") +
      '</p><div class="actions">' +
      btn("cancelRetire", "cancel") +
      btn("doRetire", "retire", "danger") +
      "</div>",
  );
}
function picture() {
  draw();
  const content = imageCard(
    canvas,
    t("title"),
    screen === "summary" && run
      ? run.mode === "experiment"
        ? t("attempts") + " " + run.history.length
        : t("score") + " " + run.score
      : shown.floor + " F",
  );
  if (content)
    dialog(
      t("saveImage"),
      '<img src="' +
        content +
        '" alt="' +
        esc(t("title")) +
        '"><p class="note">' +
        t("saveHint") +
        '</p><a class="button" download="elevator-jump.png" href="' +
        content +
        '">' +
        t("saveImage") +
        "</a>",
    );
}
function share() {
  const msg = shareText(t, mode, screen === "summary" ? run : undefined);
  const url = new URL("https://twitter.com/intent/tweet");
  url.searchParams.set("text", msg);
  dialog(
    t("share"),
    '<textarea readonly aria-label="' +
      esc(t("share")) +
      '">' +
      esc(msg) +
      '</textarea><a class="button share" target="_blank" rel="noopener noreferrer" href="' +
      esc(url.href) +
      '">' +
      t("share") +
      " ↗</a>" +
      btn("copy", "copy") +
      btn("picture", "saveImage") +
      '<p class="status" id="copyState" aria-live="polite"></p>',
  );
}
modal.addEventListener("cancel", (e) => {
  if (paused && screen === "live") {
    e.preventDefault();
    if (!document.hidden) resume();
  }
});
document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>(
    "button,[data-mode]",
  );
  if (!el || el.hasAttribute("disabled")) return;
  if (el.dataset.mode && screen === "home") {
    mode = el.dataset.mode as Mode;
    render();
    return;
  }
  if (el.dataset.lang) {
    settings.lang = chooseLanguage(el.dataset.lang, []);
    save();
    close();
    render();
    return;
  }
  if (el.dataset.delta && screen === "prepare") {
    const v = Math.max(
      0,
      Math.min(
        200000,
        (input("force").valueAsNumber || 0) + Number(el.dataset.delta),
      ),
    );
    input("force").value = String(v);
    input("forceRange").value = String(v);
    updateEffective();
    return;
  }
  switch (el.id) {
    case "language":
      dialog(
        "language",
        '<div class="locale-list">' +
          locales
            .map(
              (l) =>
                '<button data-lang="' +
                l.code +
                '" lang="' +
                l.code +
                '" class="' +
                (l.code === settings.lang ? "selected" : "") +
                '">' +
                esc(l.name) +
                "</button>",
            )
            .join("") +
          "</div>",
      );
      break;
    case "settings":
      showSettings();
      break;
    case "editExperiment":
      showExperiment();
      break;
    case "saveExperiment": {
      const e = readExperiment();
      if (!e) break;
      if (screen === "prepare" && run) {
        if (!changeExperiment(run, e)) {
          get("expError")!.textContent = t("invalid");
          break;
        }
        experiment = e;
        prepare();
      } else {
        experiment = e;
        close();
        render();
      }
      break;
    }
    case "start":
    case "again":
      start();
      break;
    case "drop":
      drop();
      break;
    case "jump":
      if ((e as MouseEvent).detail === 0) jump();
      break;
    case "skip":
      if ((e as MouseEvent).detail === 0) skipToResult();
      break;
    case "pause":
      pauseGame();
      break;
    case "resume":
      resume();
      break;
    case "retire":
      askRetire();
      break;
    case "doRetire":
      if (run) {
        retire(run);
        if (simulation) {
          simulation.closeInput();
          skipping = true;
          resume();
          updateHud();
        } else summary();
      }
      break;
    case "dismiss":
    case "dismissErr":
    case "cancelRetire":
      if (paused && screen === "live") resume();
      else close();
      break;
    case "advance":
      if (run?.endReason) summary();
      else prepare();
      break;
    case "watch":
      replayTick = 0;
      replaySpeed = 1;
      replayPlaying = true;
      shown = recording.at(0);
      navigate("replay");
      break;
    case "back":
      replayPlaying = false;
      shown = recording.frames.at(-1)!;
      navigate("attempt");
      break;
    case "camera":
      camera = (camera + 1) % 3;
      draw();
      break;
    case "replayPlay":
      if (replayTick >= (recording.frames.at(-1)?.tick ?? 0)) replayTick = 0;
      replayPlaying = !replayPlaying;
      lastTime = performance.now();
      render();
      break;
    case "share":
      share();
      break;
    case "picture":
      picture();
      break;
    case "copy": {
      const field = modal.querySelector("textarea")!;
      const el = get("copyState");
      void navigator.clipboard?.writeText(field.value).then(
        () => {
          if (el) el.textContent = t("copied");
        },
        () => {
          field.select();
          if (el) el.textContent = t("shareFail");
        },
      );
      if (!navigator.clipboard) {
        field.select();
        if (el) el.textContent = t("shareFail");
      }
      break;
    }
    case "ranking":
      rankPanel(mode === "hard" ? "hard" : "normal", true);
      break;
    case "home":
      run = undefined;
      simulation = null;
      recording = new Recording();
      camera = 0;
      shown = preview();
      navigate("home");
      break;
  }
});
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  switch (el.id) {
    case "name":
      settings.name = Array.from(el.value).slice(0, 20).join("");
      if (!(e as InputEvent).isComposing && el.value !== settings.name)
        el.value = settings.name;
      save();
      break;
    case "forceRange":
      input("force").value = el.value;
      updateEffective();
      break;
    case "force":
      input("forceRange").value = el.value;
      updateEffective();
      break;
    case "seek":
      replayPlaying = false;
      replayTick = el.valueAsNumber;
      shown = recording.at(replayTick);
      if (get("replayPlay")) get("replayPlay")!.textContent = t("play");
      draw();
      break;
    case "volume":
      settings.volume = el.valueAsNumber / 100;
      save();
      break;
  }
});
document.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  switch (el.id) {
    case "sound":
      settings.sound = el.checked;
      save();
      if (settings.sound) {
        audio.unlock();
        audio.play("click");
      } else audio.stop();
      break;
    case "quality":
      settings.quality = el.value === "low" ? "low" : "standard";
      save();
      draw();
      break;
    case "unlimited":
      input("expLimit").disabled = el.checked;
      break;
    case "speed":
      replaySpeed = Number(el.value);
      break;
  }
});
ui.addEventListener("pointerdown", (e) => {
  const action = (e.target as HTMLElement).id;
  if ((action !== "jump" && action !== "skip") || !e.isPrimary || e.button !== 0 || activePointer !== null) return;
  // One press owns one action even when the jump button is replaced under the finger.
  e.preventDefault();
  activePointer = e.pointerId;
  if (action === "jump") jump();
  else skipToResult();
});
for (const event of ["pointercancel", "pointerup"])
  document.addEventListener(event, (e) => {
    if ((e as PointerEvent).pointerId === activePointer) activePointer = null;
  });
app.addEventListener("contextmenu", (e) => {
  if (screen === "live") e.preventDefault();
});
document.addEventListener("keydown", (e) => {
  if (
    e.isComposing ||
    e.repeat ||
    modal.open ||
    screen !== "live" ||
    (e.target as HTMLElement).closest(
      "input,textarea,select,[contenteditable=true]",
    )
  )
    return;
  if (e.code === "Space") {
    const button = (e.target as HTMLElement).closest("button");
    if (button && button.id !== "jump") return;
    e.preventDefault();
    jump();
  } else if (e.code === "Escape") {
    e.preventDefault();
    pauseGame();
  }
});
document.addEventListener("visibilitychange", () => {
  activePointer = null;
  if (document.hidden) {
    audio.stop();
    pauseGame();
  } else lastTime = performance.now();
});
window.addEventListener("pagehide", () => {
  activePointer = null;
  audio.stop();
  pauseGame();
});
window.addEventListener("orientationchange", () => {
  if (screen === "live") pauseGame();
});
window.addEventListener("online", () => void retryPending().catch(() => {}));
new ResizeObserver(() => {
  requestAnimationFrame(draw);
}).observe(stageElement);
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  if (busy) return;
  loadError = true;
  scene?.dispose();
  scene = null;
  audio.stop();
  if (run?.active) {
    applyOutcome(run, run.active.key, {
      kind: "technical_abort",
      reason: "renderer_lost",
    });
    simulation?.dispose();
    simulation = null;
    paused = false;
    if (run.endReason) summary();
    else prepare();
  }
  render();
  dialog(t("renderError"), btn("recover", "reload", "primary"));
});
modal.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).id === "recover") {
    close();
    void load();
  }
});
async function load() {
  if (busy) return;
  busy = true;
  loadError = false;
  render();
  try {
    scene = await createScene(canvas);
    draw();
  } catch (error) {
    console.error("Elevator scene", error);
    loadError = true;
  } finally {
    busy = false;
    render();
    if (loadError && screen !== "home")
      dialog(t("renderError"), btn("recover", "reload", "primary"));
  }
}
void load();
void retryPending().catch(() => {});
requestAnimationFrame(tick);
